---
title: "Budibase sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Budibase sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Budibase_CloudRun.md @ ce7fdd13 sha256:7f465983aa78 -->

# Budibase sur Cloud Run — Guide de lab {#budibase-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Budibase_CloudRun)**

> **Budibase n'est plus proposé sur Cloud Run. Utilisez [Budibase sur GKE](../modules/Budibase_GKE.md) à la place.** Budibase conserve
> l'intégralité de sa base de données à l'intérieur du conteneur, et Cloud Run remplace les conteneurs : lors d'une mise à jour, et à
> des moments qu'il choisit lui-même. Chaque remplacement efface l'ensemble des applications, utilisateurs et fichiers. Un **nouveau** déploiement
> de ce module est par conséquent refusé. Un déploiement **existant** peut toujours être supprimé, et sa mise à jour est suspendue
> tant que vous ne confirmez pas avec `erase_data_on_update = true`. **Exportez vos données dès maintenant, avant toute autre action :**
> voir [Déplacer un site existant vers GKE](../modules/Budibase_CloudRun.md#move-an-existing-site-to-gke).
>
> Pour apprendre à utiliser Budibase, suivez le [lab GKE](Budibase_GKE.md). Cette page est maintenue pour les propriétaires d'un site Cloud Run
> existant : la tâche 1 ne fonctionne plus, et chaque lab de fonctionnalités appliquant une modification nécessite
> `erase_data_on_update = true` et est susceptible d'effacer le site.

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 55 minutes, dont une grande partie passée à attendre le build de l'image
et le premier déploiement ; chaque lab de fonctionnalités prend 10 à 30 minutes ; l'ensemble des labs de bout en bout prend environ 6 à 7 heures.

Budibase est une plateforme low-code open-source permettant de créer des outils internes, des formulaires et des portails adossés à vos données. Le module **Budibase on Cloud Run** exécute l'image tout-en-un `budibase/budibase`, qui regroupe CouchDB, MinIO, Redis ainsi que les applications, le worker et le proxy nginx de Budibase dans **un seul conteneur** servant du HTTP sur le port 80. Le module construit une image de wrapper légère avec Cloud Build (`FROM budibase/budibase:<application_version>`, par défaut `3.39.29` ; elle n'ajoute rien, elle épingle uniquement le tag) et l'exécute en tant que service Cloud Run v2 (gen2) dimensionné à 4 vCPU / 8 Go, avec le processeur toujours alloué et exactement une instance (`min_instance_count = max_instance_count = 1`). Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`) : l'état de Budibase réside à l'intérieur du conteneur. Il s'agit d'un wrapper léger : les éléments spécifiques à Budibase (le Dockerfile du wrapper, sept identifiants internes générés dans Secret Manager — `INTERNAL_API_KEY`, `JWT_SECRET`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, `COUCH_DB_PASSWORD` —, le mot de passe généré du premier administrateur et les variables d'environnement `BUDIBASE_ENVIRONMENT=PRODUCTION`, `SELF_HOSTED=1`, `COUCH_DB_USER`, `LOG_LEVEL`) proviennent de la configuration partagée de l'application Budibase, et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_CloudRun.

> **Chaque nouvelle révision démarre avec un Budibase vide.** Budibase conserve l'intégralité de son état — les documents CouchDB regroupés (utilisateurs, applications, données) et le stockage d'objets MinIO — sous `/data` à l'intérieur du conteneur, et ce module n'y monte rien. Toute mise à jour qui crée une nouvelle révision (une nouvelle image, une variable d'environnement modifiée, un conteneur redimensionné, un nouveau point de montage) démarre une nouvelle instance dont le dossier `/data` est vide, tout comme lorsque Cloud Run remplace une instance. Traitez cette variante comme une démo ; pour un Budibase que vous conservez, utilisez la variante GKE, qui place `/data` sur un disque persistant.

Ce lab consiste à exploiter **le module Cloud Run et la plateforme Google Cloud**, et non les fonctionnalités de création d'applications de Budibase. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Core (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris en vous connectant en tant que premier administrateur Budibase. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → restaurer (rollback). Deux groupes (SQL personnalisé, base de données) n'ont aucune action à effectuer car il n'y a pas de base de données ; leurs labs expliquent pourquoi et présentent les protections. Le groupe de sauvegarde copie les buckets du module, qui ne contiennent aucune des données propres à Budibase.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer Budibase avec les valeurs par défaut, se connecter en tant qu'administrateur et répertorier chaque ressource créée | 40–55 min | Baseline | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Budibase sous son propre compte de service afin qu'aucune autre application ne puisse lire ses identifiants internes | 20–25 min | Non | Isolation seule : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Comprendre pourquoi Budibase s'exécute sous la forme d'une unique instance 4 vCPU / 8 Go toujours active, et quel est l'impact de la mise à l'échelle ou d'une nouvelle révision sur ses données | 20–30 min | Oui (instance toujours active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et ajouter une connexion Google en amont de Budibase | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, et voir les valeurs nommées comme des secrets migrées automatiquement vers Secret Manager | 20 min | Négligeable | Aucun |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, et ce qui protège réellement une application Budibase | 10 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Budibase, qui ne possède pas de base de données SQL | 5 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Budibase derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse, et comprendre pourquoi aucun des deux ne peut contenir le dossier `/data` de Budibase | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » de Budibase et les vérifications au moment de la planification qui garantissent sa cohérence | 10 min | Non | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui vérifie l'endpoint d'état de Budibase | 25 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Budibase, comprendre pourquoi la révision est Ready avant l'application elle-même, et ajouter un test de disponibilité et une alerte personnalisée | 20 min | Faible | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte, et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Budibase depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Expliquer pourquoi cette variante est éphémère et quelles modifications effacent ses données.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au
  préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet
  cible et, sinon, le provisionne avant ce module (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée** et un quota de vCPU Cloud Run régional suffisant pour une instance de 4 vCPU toujours active.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Un accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `JWT_SECRET_ID`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérifiez en relisant l'objet déployé.** Un apply vert prouve seulement que Terraform a terminé. Chaque étape *Verify* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'endpoint. Les tests de groupe sur le socle ont révélé plusieurs paramètres qui s'appliquent proprement et ne font rien ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Budibase (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme génère les sept identifiants internes et le mot de passe de l'administrateur dans Secret Manager, compile l'image wrapper avec Cloud Build (`FROM budibase/budibase:3.39.29`) et démarre le service. Il n'y a pas
   de base de données ni de job d'initialisation. Les premiers apply prennent environ **20 à 35 minutes**,
   la majeure partie étant consacrée à la compilation de l'image.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~budibase" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   JWT_SECRET_ID=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~budibase-jwt-secret" --format="value(name.basename())" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "JWT secret: $JWT_SECRET_ID"
   ```

La configuration de base par défaut : 4 vCPU / 8 GiB, CPU toujours alloué, exactement une instance, gen2,
pas de base de données (`database_type = "NONE"`, `enable_cloudsql_volume = false`), pas de NFS, Redis désactivé, et
trois buckets : `gcs-$SERVICE-data` (depuis `storage_buckets`), `gcs-$SERVICE-storage` (ajouté par la
configuration Budibase) et `gcs-$SERVICE-backups` (toujours créé par le socle). **Rien
ne monte aucun d'eux** : les données propres de Budibase restent sur le répertoire `/data` du conteneur.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Attendez que Budibase réponde. La révision est `Ready` avant que l'application ne soit prête, préférez donc le polling plutôt que
   de vous fier à une seule requête :

   ```bash
   for i in $(seq 20); do
     code=$(curl -s -o /dev/null -w "%{http_code}" "$SERVICE_URL/builder"); echo "$(date +%T) $code"
     [ "$code" = "200" ] && break; sleep 15
   done
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$SERVICE_URL/"   # 301 …/builder
   ```

   Attendez `502` pendant la première ou les deux premières minutes après le démarrage d'une nouvelle instance, puis `200`. *Les ~80 s de
   502 derrière un réplica `Ready` proviennent de la version de référence du 2026-08-15.* `/` redirige vers `/builder` ; la sonde de vivacité appelle `/` et accepte la
   redirection.

2. Vérifiez ce que les paramètres de démarrage ont transmis à Budibase :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('BUDIBASE_ENVIRONMENT','SELF_HOSTED','COUCH_DB_USER','LOG_LEVEL','INTERNAL_API_KEY','JWT_SECRET','MINIO_ACCESS_KEY','MINIO_SECRET_KEY','API_ENCRYPTION_KEY','REDIS_PASSWORD','COUCH_DB_PASSWORD','DB_HOST')})"
   ```

   Attendu : `BUDIBASE_ENVIRONMENT = PRODUCTION`, `SELF_HOSTED = 1`, un `COUCH_DB_USER`, un
   `LOG_LEVEL`, les sept identifiants sous forme de références `<secret>`, et **pas** de `DB_HOST` — il n'y a
   pas de base de données Cloud SQL.

3. **Connectez-vous en tant qu'administrateur.** Budibase a déjà créé le compte, de sorte que personne d'autre ne peut s'approprier
   le site. Lisez le mot de passe (le nom du secret est également la sortie de déploiement
   `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~budibase AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL/builder` dans un navigateur, connectez-vous avec l'e-mail indiqué dans `admin_email` (par défaut
   `admin@example.com`) et ce mot de passe, puis créez une application pour confirmer que les écritures fonctionnent.

4. Constatez l'caractère éphémère par vous-même (facultatif, 5 minutes) : après avoir créé l'application,
   forçons une nouvelle révision avec une modification anodine — **Update** avec
   `environment_variables = { LAB_REVISION = "2" }` — attendez que `/builder` retourne 200, et
   rechargez : vous devez vous reconnecter et votre application a disparu. Rétablissez la variable par la suite (ce
   qui constitue une autre nouvelle révision). *Cela découle du code (rien n'est monté sur `/data`) ; cela ne
   faisait pas partie du jeu de tests.*

Ce que la configuration de référence a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export
gcloud secrets list --project="$PROJECT" --filter="name~budibase" --format="value(name.basename())"
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Attendez un job (`$SERVICE-files-export`, la sauvegarde des fichiers du lab 7), huit secrets `secret-<tenant><hash>-budibase-…` (sept identifiants et `…-admin-password`) et les trois buckets listés
ci-dessus.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Budibase avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs autorisés à accéder via IAM et à recevoir les alertes de surveillance (par exemple, ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module (par exemple, &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "erp" } # lowercase keys/values
dedicated_service_account_id = "budibase-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: budibase-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~budibase-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Budibase still works under the new identity (its secrets are readable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/builder"   # expect 200 (after the ~2 min start-up)
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$JWT_SECRET_ID" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte tous les jobs ainsi que le service ; faites-le
   pendant une période creuse. Le supprimer remet Budibase sur le compte partagé. Le changement d'
   identité crée une nouvelle révision, de sorte que les données Budibase sont réinitialisées (voir la Vue d'ensemble).
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le compte partagé ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant en tant que compte partagé ; le compte dédié est supprimé par l'apply.

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la barrière de sécurité n'y a pas non plus été exercée (elle nécessite des rôles d'organisation) ; non réexécuté sur Budibase.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"budibase"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager. (par ex., 'budibase') |
| `display_name` | `"Budibase"` | Yes | Nom explicite de l'application. Affiché dans l'interface utilisateur de la plateforme. (par ex., 'Budibase Low-code Platform') |
| `description` | see `variables.tf` | Yes | Brève description de l'objectif de l'application. (par ex., 'Budibase open-source low-code platform on Cloud Run') |
| `application_version` | `"3.39.29"` | Yes | Version de Budibase à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée 'v4.6.0', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez la configuration. |
| `admin_email` | `"admin@example.com"` | **No** | Adresse e-mail de connexion du premier administrateur, créée avec un mot de passe généré (Secret Manager, sortie `admin_password_secret`). Utilisé uniquement tant que le site ne compte encore aucun utilisateur. (par ex., 'admin@example.com') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Budibase (lab)"                 # free text
description         = "Budibase lab deployment"        # becomes the Cloud Run service description
application_version = "<an exact budibase/budibase tag>"   # default 3.39.29
```

**Ce que font les champs Budibase de ce groupe :**

- `display_name` est le nom affiché dans la plateforme et sur le tableau de bord de surveillance.
- `description` est transmis à la configuration de l'application Budibase **et** réintégré par
  ce wrapper, de sorte qu'il parvient bien à la description du service Cloud Run.
- `application_version` est le tag `budibase/budibase` avec lequel l'image wrapper est construite `FROM`. Il est
  passé comme argument de build `BUDIBASE_VERSION` (et non `APP_VERSION`, que le socle définit
  lui-même), de sorte que le tag que vous choisissez est le tag que vous obtenez. Choisissez-en un qui existe sur la page `budibase/budibase` de Docker Hub.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update** en mode avancé. Un changement de version lance un build **Cloud Build** de l'image wrapper
(quelques minutes) et crée une nouvelle révision ; la description met à jour le service sur place.
**La nouvelle révision démarre avec un Budibase vide** — exportez d'abord toute application que vous auriez créée (Lab 7).

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# Budibase lab deployment   …/budibase:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Puisqu'ouvrez `/builder` et connectez-vous avec le mot de passe provenant de Secret Manager (nouvelle révision, `/data` vide) ; la version est affichée dans les paramètres du builder. *Version bump, build et nouvelle révision vérifiés sur `App_CloudRun` ; non réexécuté sur Budibase.*

#### Pour aller plus loin {#explore-further-1}

- Laissez `application_version` inchangé et définissez uniquement `container_build_config` pour constater que le wrapper est reconstruit à partir du même tag ; le digest de l'image ne change que si le tag de Docker Hub a bougé.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Les deux sont intégrés dans le nom de chaque ressource ; une modification crée un service, des buckets et des secrets flambant neufs, tout en rendant orphelins ou en détruisant les anciens — y compris les sept identifiants internes.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Un tag qui n'existe pas fait échouer l'étape Cloud Build ; le service conserve sa révision précédente.
- `application_version = "latest"` compile la release testée `v4.6.0`, et non ce que Docker Hub appelle actuellement latest.

#### Rétablir {#revert-1}

```hcl
display_name        = "Budibase"
description         = "Budibase - Open-source low-code platform for building internal tools, forms, and portals"
application_version = "3.39.29"
```

(Copiez la valeur par défaut exacte `description` du formulaire si elle diffère.)

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** comprendre pourquoi Budibase s'exécute en tant qu'instance unique permanente de 4 vCPU / 8 GiB, et
> l'impact de cette modification sur ses données.

**Vous allez :** relire les paramètres d'exécution · taguer le service avec des labels et des annotations · comprendre
pourquoi la mise à l'échelle à zéro (scale-to-zero), une seconde instance et la répartition du trafic entraînent toutes une perte ou une division des données Budibase.
**Durée :** 20 à 30 min · **Coût :** le socle héberge déjà une instance permanente de 4 vCPU ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour compiler une image modifiée à partir du code source à l'aide de Cloud Build. |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Budibase par défaut. |
| `cpu_limit` | `"4000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. L'image tout-en-un lance à froid environ 10 processus lourds (CouchDB/Erlang, clouseau/JVM, LiteLLM/Python, Postgres intégré, Redis, MinIO, application Node + worker, nginx) ; sur Cloud Run gen2, la première exécution de chaque binaire volumineux génère un défaut de page depuis l'image streamée, ce qui sature le CPU. Par conséquent, 4 vCPU (8 avec l'accélération au démarrage) sont nécessaires pour lier le port nginx avant l'expiration de la fenêtre de démarrage. (par ex., '4000m') |
| `memory_limit` | `"8Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. L'image tout-en-un de Budibase regroupe CouchDB + MinIO + Redis + LiteLLM intégré (Python) + sa propre base de données Postgres + clouseau (Java -Xmx2G) + l'application/worker Node dans UNUL conteneur. Au repos juste après le démarrage, cela représente déjà environ 2,75 Gi, et sur Cloud Run gen2, le répertoire inscriptible /data (état CouchDB/MinIO/SQS/litellm-postgres) se trouve en mémoire et est ÉGALEMENT décompté de cette limite — ce qui provoque des boucles OOM à 4 Gi (redémarrages de l'instance toutes les ~60 s). 8 Gi constitue le minimum fiable (qui est également le maximum autorisé pour 2 vCPU). (par ex., '8Gi') |
| `cpu_always_allocated` | `true` | Oui | Lorsque défini sur true, le CPU est alloué en tout temps (cpu_idle=false, facturation basée sur l'instance). Défini par défaut sur TRUE pour Budibase : le conteneur exécute SERVER_ROLE=all_in_one (web + worker Celery + beat), et le worker/beat doivent continuer à traiter les événements d'erreur ingérés, les nettoyages planifiés et les notifications entre les requêtes. La facturation basée sur les requêtes briderait le worker à environ 0 CPU en cas d'inactivité. Maintenez à true avec min_instance_count>=1. |
| `container_resources` | `null` | Yes | Limites de ressources processeur et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex., '2000m'). memory_limit est spécifié en Mo ou Go (par ex., '4Gi'). Lorsqu'il est défini, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. Budibase utilise 1 par défaut : le conteneur tout-en-un exécute CouchDB + MinIO + Redis intégrés et conserve toutes ses données en local. Par conséquent, la mise à l'échelle à zéro (scale-to-zero) ferait perdre le magasin de données en cours d'exécution. REMARQUE : Cloud Run ne dispose pas de disque local durable, un déploiement Cloud Run est donc éphémère et réservé aux démos — utilisez la variante GKE (PVC en mode block sur /data) pour la persistance. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Budibase stocke l'ensemble des données dans un conteneur tout-en-un unique, il doit donc s'exécuter sous la forme d'UNE SEULE instance — conservez la valeur 1 (plusieurs réplicas ne partageant pas les données). |
| `container_port` | `80` | Oui | Port TCP sur lequel Budibase écoute à l'intérieur du conteneur. Le proxy nginx de l'image tout-en-un dessert l'ensemble de l'application sur le port 80. |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Yes | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour des connexions sécurisées via socket Unix PostgreSQL. Budibase intègre sa propre base CouchDB et n'utilise aucune base de données SQL externe, cette option est donc désactivée par défaut (false). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Toujours activé pour Budibase (image Docker Hub). |
| `traffic_split` | `[]` | Yes | Allocation du trafic entre les réplicas Cloud Run pour les déploiements canaris. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |

**Pourquoi les valeurs par défaut sont configurées ainsi.** Le conteneur unique exécute CouchDB, MinIO, Redis, LiteLLM ainsi que les applications Budibase, le worker et le proxy sous pm2. C'est pourquoi il requiert 4 vCPU / 8 GiB, et pourquoi `cpu_always_allocated = true` : les processus d'arrière-plan continuent de fonctionner entre les requêtes, et seraient bridés avec un CPU alloué à la demande. `min_instance_count = 1` maintient l'instance active — à `0`, Cloud Run supprime l'instance inactive au bout d'environ 15 minutes et, avec elle, chaque application et utilisateur dans `/data`. `max_instance_count = 1` empêche le démarrage d'une seconde instance dotée de sa propre base CouchDB séparée et vide.

#### Étape 1 — Configurer {#step-1--configure-2}

Modifiez uniquement les paramètres qui n'affectent pas le chemin des données :

```hcl
timeout_seconds     = 600                            # long-running builder requests
service_labels      = { tier = "lowcode" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Une nouvelle révision est créée (les labels et annotations font partie du template), ce qui réinitialise les données Budibase (consultez la section Vue d'ensemble). Comptez environ 3 à 5 minutes, plus le temps de démarrage propre à Budibase.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Résultat attendu : `cpu: 4000m` (ou `'4'`), `memory: 8Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'` (toujours alloué), `execution-environment: gen2`, `timeoutSeconds: 600`, ainsi que votre label et votre annotation. *Vérifié sur `App_CloudRun` ; non réexécuté sur Budibase.*

#### Pour aller plus loin {#explore-further-2}

- **Lisez les paramètres du chemin de données sans les modifier.** `traffic_split` enverrait une partie du trafic
  vers une révision plus ancienne — dont l'instance possède son propre `/data` différent — de sorte que les utilisateurs verraient deux
  Budibase différents selon les requêtes. `min_instance_count = 0` perd tout après
  15 minutes d'inactivité. `max_instance_count = 2` attribue à chaque instance sa propre base CouchDB. Aucune de ces options n'est
  utile sur cette variante.
- `container_image_source = "prebuilt"` avec `container_image = "budibase/budibase:<tag>"`
  ignorerait le build du wrapper et mettrait à la place l'image amont en miroir (*code uniquement*).

#### Points de vigilance {#watch-out-for-2}

- **Mémoire.** Ne descendez pas en dessous de la valeur par défaut de 8 GiB sans effectuer de mesures : les cinq processus se la partagent,
  et un arrêt pour dépassement de mémoire (OOM kill) redémarre le conteneur avec un `/data` vide.
- `container_port` doit rester 80 — le proxy nginx intégré y écoute.
- `enable_cloudsql_volume = true` est refusé au moment du plan : il n'y a pas de base de données à laquelle le proxy
  peut se connecter.
- `cloudsql_volume_mount_path` et `container_protocol` n'ont rien à régir ici.
- Une instance à 4 vCPU toujours active mobilise en permanence un quart d'un quota régional Cloud Run typique de 16 vCPU.

#### Rétablir {#revert-2}

```hcl
timeout_seconds     = 300
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Budibase et exiger une
> connexion Google avant qu'un utilisateur ne voie la page de connexion de Budibase.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic peuvent accéder au service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Contrôle quel trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs autorisés à accéder via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder via l'IAP. (ex. : ['group:support@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/builder" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/builder` renvoie 200. *Vérifié sur `App_CloudRun` ; non réexécuté sur Budibase.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un appel non authentifié `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion Budibase.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Filets de sécurité, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant toute modification. C'est intentionnel : l'activation d'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Budibase accessible
  à personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Budibase (les sources de données
  REST et de base de données interrogées par vos applications, SMTP, fournisseurs d'IA) via Cloud NAT. Utilisez-le lorsqu'une source de données
  se trouve sur un réseau privé ou liste une adresse de sortie fixe dans une liste autorisée. Vérifiez que le service répond toujours par 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic d'entrée interne ;
  page `Error 404 (Not Found)!!1` de Google = autorisation d'invocation manquante ; page 404
  propre à Budibase = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une authentification en amont de Budibase ; Budibase requiert toujours sa propre connexion en aval.
- Chaque apply dans ce lab crée une révision, ce qui réinitialise les données de Budibase.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation de l'IAP rétablit la liaison d'invoker public.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre des configurations et des identifiants à Budibase en toute sécurité, et observer le module maintenir
> les valeurs sensibles hors du texte en clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable au nom d'identifiant en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte en clair injectées dans la révision Cloud Run. À utiliser pour la configuration Budibase non sensible (par ex. &#123; ZAMMAD_RAILSSERVER_HOST = "0.0.0.0" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer un secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qui est requis pour les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create budibase-lab-secret --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  LOG_LEVEL         = "debug"                 # a Budibase setting: overrides the module's value
  BUDIBASE_LAB_MARK = "group-6"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { BUDIBASE_LAB_SECRET = "budibase-lab-secret" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à un nouveau secret (pour `SMTP_PASSWORD`), à des attributions IAM sur les secrets et à une nouvelle révision (qui
réinitialise les données Budibase). Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (LOG_LEVEL|BUDIBASE_LAB_MARK|BUDIBASE_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50   # more verbose with LOG_LEVEL=debug
```

Attendu : `LOG_LEVEL` (maintenant `debug`) et `BUDIBASE_LAB_MARK` contiennent des lignes en clair `value:` ;
`BUDIBASE_LAB_SECRET` et `SMTP_PASSWORD` contiennent des blocs `secretKeyRef` (sans texte en clair) ; un secret
nommé `secret-$SERVICE-env-smtp-password-...` existe. *Vérifié sur `App_CloudRun` ; non réexécuté sur Budibase.*

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et relancez apply : `SMTP_PASSWORD` s'affiche
  désormais en texte clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il n'échoue pas),
  et la révision échoue ensuite à démarrer car le secret ne peut pas être résolu.
- **Paramètres Budibase par variable d'environnement.** Budibase lit ses options d'auto-hébergement depuis
  l'environnement. C'est donc dans ce groupe que vous les configurerez (par exemple le serveur SMTP pour les e-mails d'invitation). Vérifiez les noms de variables par rapport à la documentation Budibase correspondant à votre balise.

#### Points de vigilance {#watch-out-for-4}

- **Ne remplacez pas les sept identifiants internes** (`INTERNAL_API_KEY`, `JWT_SECRET`, les clés
  MinIO, `API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, `COUCH_DB_PASSWORD`) et n'ajoutez pas de versions à
  leurs secrets : Budibase s'en sert pour indexer ses données stockées.
- `secret_rotation_period` programme uniquement des notifications de rotation sur les secrets ; il ne fait aucune rotation.
- Les secrets sont lus au démarrage d'une instance. Une nouvelle version d'un secret référencé ne parvient à Budibase
  qu'lors de la révision suivante ou du redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la politique d'emplacement.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete budibase-lab-secret --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** découvrir ce que la sauvegarde planifiée du socle copie sur un module dépourvu de base de données,
> et ce qui protège réellement une application Budibase.

**Vous allez :** trouver le job de sauvegarde des fichiers et sa planification · voir ce que fait `backup_retention_days`
ici · comprendre le rôle d'une importation ici · exporter une application depuis Budibase même.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'import de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (ex. : 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL. Par conséquent,
il ne crée aucun job `db-export`. Le site disposant de ses propres buckets, il crée à la place le job
`$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à
`backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-data` et `gcs-$SERVICE-storage` dans
`files/data/` et `files/storage/` du bucket de sauvegardes `gcs-$SERVICE-backups`. Il n'y a pas
d'archive `backups/backup-<time>.tar.gz`, car le site ne possède aucun dossier sur le disque partagé.
**Les données propres de Budibase ne figurent pas dans cette sauvegarde** : elles restent sur le `/data` du conteneur, et rien
ne monte les deux buckets. `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde
supprime les archives plus anciennes que ce nombre de jours, et un site ne comportant que des buckets n'en a aucune ; la copie en cours d'exécution
dans `files/` n'est jamais élaguée. `enable_backup_import = true` n'est plus refusé au moment du plan ; la
fin de l'étape 3 indique son rôle ici. Les autres champs d'importation (`backup_source`, `backup_file`,
`backup_format`) ne sont lus que lors d'une importation.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; le service n'est pas touché. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant l'existence de la sauvegarde des fichiers, le plan refusait cette option (*"enable_backup_import = true requires database_type to be set to a valid database engine (not "NONE")."*). Désormais, la mise à jour crée le job `$SERVICE-files-import` et l'exécute. Un site sans dossier sur le disque partagé n'a pas d'archive, donc `backup_file` peut rester tel quel : le job recopie chaque bucket depuis `files/<bucket>/` du bucket de sauvegardes du site, et ce uniquement lorsqu'aucun des buckets du site ne contient de fichier. Sur ce site, les deux buckets ne contiennent aucune donnée de Budibase et sont vides, sauf si vous y déposez quelque chose. Par conséquent, le bucket de sauvegardes ne contient pas non plus de copie de ces données : le job s'arrête avec le message *"… holds no copy of a bucket of this site, so there is nothing to restore. Nothing has been changed."* et la mise à jour échoue. S'il y a des fichiers dans un bucket, il s'arrête avec *"… already holds files"* à la place. Une importation ne pourrait de toute façon pas restaurer une application Budibase : les applications ne se trouvent pas dans les buckets. Pour effectuer une restauration, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` du bucket de sauvegardes de l'ancien site dans le nouveau (`gcloud storage rsync -r
gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis effectuez une mise à jour avec `deploy_application = true` et `enable_backup_import = true` ; consultez la section *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lecture depuis le code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur Budibase. La configuration « no database » est prouvée sur `App_CloudRun`.*

**Protéger une application Budibase.** Utilisez l'export natif de Budibase : dans le builder, ouvrez le menu d'une application et exportez-la vers un fichier sur votre poste de travail ; importez-la ensuite dans un nouveau Budibase. Étant donné que chaque nouvelle révision de cette variante démarre vide, effectuez un export avant toute **Update** *(comportement propre au produit Budibase, non testé ici).*

#### Points de vigilance {#watch-out-for-5}

- Le bucket de sauvegardes est supprimé avec le déploiement et, sur ce module, il ne contient que les copies des deux buckets, qui sont vides à moins que vous n'y placiez quelque chose.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer la CI/CD des déploiements directs Cloud Build vers un pipeline Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module mais **n'est pas transmis** par `Budibase_CloudRun/main.tf`. Par conséquent, la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique indépendamment de votre configuration ; Binary Authorization est enregistré sur le service, mais rien n'est bloqué.

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas modifiable sans risque : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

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

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub constitue une configuration externe et ne fait pas partie de cet enregistrement.*

Budibase est déjà construit à partir d'un Dockerfile (le wrapper d'une ligne dans la configuration de Budibase). Un dépôt contenant ce Dockerfile suffit donc au déclencheur pour effectuer le build. Chaque build poussé crée une révision, et avec elle, un Budibase vide.

#### Pour aller plus loin {#explore-further-5}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service et ses propres jobs — et, sur Budibase, son propre `/data` vide. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment de la génération du plan (plan-time).
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

Des scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Budibase n'en a pas : son instance CouchDB est intégrée au conteneur et ne prend pas en charge le SQL.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement affiche l'échec du plan et le service continue de desservir sa révision actuelle (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/builder"` → 200). *La protection est assurée par la validation du socle ; la configuration « no database » est prouvée sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Budibase derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web (WAF), d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (ce qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à Budibase sur un nom d'hôte automatique `nip.io` · prouver que les probes de type XSS et injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (l'approvisionnement du certificat prend la majeure partie du temps) · **Coût :** oui — une règle de transfert globale, une adresse IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un service DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor frontal d'un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre
15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Budibase through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/builder"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/builder?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/builder?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Résultat attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux (rate-based ban), et les deux URL de probe renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Budibase.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `apps.<your-domain>` pointant vers `LB_IP`, puis configurez `application_domains = ["apps.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/builder" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/builder" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Connectez-vous via le nom d'hôte de l'équilibreur de charge, et non via l'URL fermée `run.app`, une fois que Cloud Armor est activé. Les sessions Budibase sont liées à l'hôte sur lequel vous vous êtes connecté.
- Les règles OWASP peuvent bloquer des requêtes légitimes du builder contenant du code ou du texte de type SQL (par exemple, une requête ou une liaison JavaScript que vous enregistrez). Si l'enregistrement dans le builder commence à renvoyer une erreur 403, consultez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée.
- L'activation de Cloud Armor crée une nouvelle révision (modifications des flux entrants), ce qui réinitialise les données de Budibase.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière (rollback) supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit l'accès entrant (ingress) à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse, et comprendre pourquoi ni GCS Fuse ni NFS ne peuvent rendre le stockage `/data` de Budibase durable sur Cloud Run.

**Vous allez :** ajouter un bucket et le monter · relire le point de montage depuis la révision · comprendre pourquoi `/data` reste dans le conteneur.
**Durée :** 20 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **No** | Attache un volume NFS partagé au service Cloud Run. DOIT obligatoirement être défini sur false pour Budibase : Cloud Run bloque le démarrage du conteneur tant que chaque montage de volume configuré ne réussit pas, de sorte qu'un montage NFS dont le serveur/l'export n'est pas joignable empêche le conteneur de démarrer (aucun log d'application, rien ne lie le port 80, boucle de redémarrage d'environ 60 s). C'est également inutile ici — l'image tout-en-un conserve TOUT son état (CouchDB/MinIO/Redis/Postgres intégré) sous /data, et PAS sous nfs_mount_path (/opt/budibase/storage), le montage ne persistant donc rien. Cloud Run ne disposant de toute façon pas de disque local durable, cette variante est éphémère et réservée aux démos ; utilisez la variante GKE (PVC bloquant sur /data) pour une vraie persistance. |
| `nfs_mount_path` | `"/opt/budibase/storage"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex. '/opt/budibase/storage') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                            # restate the default, or it is deleted
  { name_suffix = "lab-files", versioning_enabled = true },
]
gcs_volumes = [
  { name = "lab-files", mount_path = "/mnt/lab-files", readonly = false },   # bucket_name derived from name
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-lab-files` et une nouvelle révision avec le volume GCS Fuse (la nouvelle révision réinitialise les données de Budibase). Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -B2 -A6 "lab-files"          # a csi gcsfuse volume and a volumeMount at /mnt/lab-files
```

*Vérifié sur `App_CloudRun`, montage GCS Fuse sur une révision Cloud Run ; non réexécuté sur Budibase.* Budibase lui-même ne lit jamais `/mnt/lab-files` ; le montage démontre uniquement le mécanisme.

**Pourquoi ne rien monter sur `/data` ?** CouchDB et MinIO ont besoin d'un système de fichiers local POSIX avec un verrouillage fiable et `fsync`. GCS Fuse ne fournit pas de verrouillage par plage d'octets (byte-range), et exécuter une base de données sur un stockage réseau est la classe d'échec que cette plateforme a documentée pour SQLite, MongoDB et LevelDB. Le module Budibase ne le propose pas, et pointer `gcs_volumes` ou `nfs_mount_path` vers `/data` n'est *pas testé et n'est pas pris en charge*. L'option durable est la variante GKE, qui monte un disque persistant sur `/data`.

Les autres champs : `enable_nfs` (par défaut `false`) monterait le partage NFS partagé sur `nfs_mount_path` (`/opt/budibase/storage`), que Budibase n'utilise pas pour ses données ; `nfs_instance_name` / `nfs_instance_base_name` choisissent le serveur NFS lorsqu'il est actif. Le bucket `gcs-$SERVICE-storage` ajouté par la configuration de Budibase est créé mais non monté.

#### Points de vigilance {#watch-out-for-8}

- `storage_buckets` remplace toute la liste : omettre `data` **supprime** `gcs-$SERVICE-data` (`force_destroy` est par défaut à true).
- `image_retention_days`, `max_images_to_retain` et `delete_untagged_images` (Lab 10) ne peuvent pas élaguer le registre partagé détenu par Services_GCP.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []
```

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » de Budibase et les protections qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données Cloud SQL ou de proxy · voir le plan refuser la rotation et le proxy · apprendre quels champs de ce groupe n'ont aucun effet sur Budibase.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Budibase intègre sa propre instance CouchDB à l'intérieur de l'image tout-en-un, il ne provisionne donc AUCUNE base de données gérée externe. |
| `db_name` | `"budibase"` | Yes | Nom de la base de données PostgreSQL pour Budibase. (par ex. 'budibase') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"budibase"` | Yes | Nom d'utilisateur de la base de données PostgreSQL pour Budibase. (par ex. 'budibase') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex., 90) |

**Ce qui s'applique ici.** `database_type = "NONE"` est la valeur par défaut pour Budibase et doit le rester : la base CouchDB de Budibase se trouve à l'intérieur du conteneur. De ce fait, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe pour l'application et aucun job de base de données. `db_name`, `db_user` et `database_password_length` ne changent donc rien (le texte de leur formulaire mentionne toujours PostgreSQL), et `rotation_propagation_delay_sec` n'est lu que par la rotation.

#### Étape 1 — Configurer {#step-1--configure-10}

Soumettez, un par un, chacun de ces éléments et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Chacun échoue lors du plan avec un message nommant `database_type = "NONE"` ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_HOST|DB_PASSWORD"           # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

*`database_type = "NONE"` avec `enable_cloudsql_volume = false` est éprouvé sur `App_CloudRun` ; non réexécuté sur Budibase.*

#### Points de vigilance {#watch-out-for-9}

- **Ne modifiez pas `database_type`.** Un moteur Cloud SQL créerait une base de données que Budibase ne lit jamais, et le plan exigerait alors les paramètres de proxy qui l'accompagnent.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents à côté de Budibase.

**Vous allez :** ajouter une paire enchaînée de jobs d'initialisation · ajouter un job planifié qui vérifie le point de terminaison d'état de Budibase · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Liste des jobs Cloud Run exécutés pendant le déploiement pour initialiser Budibase. |
| `cron_jobs` | `[]` | Yes | Liste des tâches planifiées récurrentes pour la maintenance de Budibase. |

Budibase n'a **pas de job d'initialisation par défaut** — il configure lui-même ses composants intégrés CouchDB et MinIO au premier démarrage —, il n'y a donc rien à redéfinir. Les jobs s'exécutent en tant que jobs Cloud Run distincts : ils ne peuvent pas atteindre la base CouchDB située à l'intérieur du conteneur du service, mais seulement ses points de terminaison publics.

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
  name = "status-check", schedule = "*/30 * * * *", image = "curlimages/curl:8.10.1"
  # a literal URL: Cloud Run does not expand $(VAR); -f fails the job on an HTTP error
  args = ["-fsS", "<your-service-url>/builder"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-status-check` ainsi que le déclencheur du planificateur (scheduler), et exécute les deux jobs d'initialisation dans l'ordre. Le service lui-même n'est pas modifié. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT"
gcloud run jobs executions list --job="$SERVICE-status-check" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.failedCount)"
```

Résultat attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; le planificateur est `ENABLED` ; l'exécution manuelle a réussi. *Vérifié sur `Odoo_CloudRun`, ordonnancement des jobs et planificateur du Lab 13 ; non réexécuté sur Budibase.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Pointez plutôt le job cron vers `/` : `curl -f` ne suit aucune redirection et traite le code 301 comme un succès, il prouve donc moins de choses que `/builder`.

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- `script_path` est résolu par rapport au répertoire du socle ; Budibase ne livre aucun script de job.
- Un job ne peut pas sauvegarder `/data` : il s'exécute dans son propre conteneur avec son propre système de fichiers.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de Budibase — et pourquoi la révision est prête (Ready) avant l'application —, puis ajouter un test de disponibilité et votre propre alerte.

**Vous allez :** lire les sondes en direct · ajouter un test de disponibilité sur `/builder` · ajouter une alerte de volume de requêtes · voir quels champs de sonde sont inactifs.
**Temps :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage de Cloud Run. Le proxy nginx de l'image tout-en-un de Budibase lie le port 80 en quelques secondes, mais renvoie 502 tant que les services amont groupés (CouchDB/MinIO/app) n'ont pas fini de démarrer (~1-2 min). Une sonde HTTP sur '/' continue donc d'échouer (502) pendant toute la fenêtre de démarrage des services amont et ne marque jamais la révision comme Ready (prête), ce qui maintient le service hors service. Une sonde TCP réussit dès que nginx lie le port, permettant à la révision de passer à Ready pendant que les services amont finissent en arrière-plan (même modèle que la sonde web Dify). |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité de Cloud Run. Cloud Run ne prend PAS en charge les sondes de vivacité TCP (uniquement au démarrage), il s'agit donc d'une sonde HTTP sur '/'. Un initial_delay_seconds élevé (240s) couvre la fenêtre d'environ 1-2 min suivant le démarrage où le proxy renvoie toujours 502 pendant que les services amont groupés démarrent ; ensuite, '/' renvoie 301 (un succès de type 2xx-3xx). |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine quand le conteneur est prêt à recevoir du trafic après son démarrage. Budibase présente un démarrage lent en raison de la migration de schéma au premier démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échec pendant failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Les sondes en direct proviennent de `startup_probe` et `liveness_probe`**, que la configuration de Budibase transmet au socle :

- `startup_probe` — **TCP** sur le port 80, délai initial de 30 s, toutes les 15 s, jusqu'à 40 échecs (environ dix minutes). Elle réussit dès que le proxy nginx lie le port, ce qui se produit avant que les services groupés ne soient prêts — d'où les erreurs 502 juste après un démarrage.
- `liveness_probe` — **HTTP** `GET /`, délai initial de 240 s, toutes les 30 s, 3 échecs. `/` répond 301 à `/builder`, ce qui est compté comme un succès. (Cloud Run n'accepte pas de sonde de vivacité TCP.)

`startup_probe_config` et `health_check_config` sont déclarés et transmis, mais le socle utilise plutôt les sondes de la configuration de l'application, de sorte que leur modification n'a aucun effet sur la révision. La configuration de Budibase définit également un `readiness_probe`, qui n'est lu par personne.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/builder", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "budibase-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

`min_instance_count` vaut déjà 1, le test de disponibilité est donc créé (le socle l'ignore sur un service avec mise à l'échelle à zéro).

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour (Update)**. Crée le test de disponibilité et la règle d'alerte ; la révision reste inchangée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # tcpSocket port 80 / httpGet path /
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /builder 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~budibase-request-volume" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur Budibase.*

#### Pour aller plus loin {#explore-further-8}

- Modifiez `health_check_config.path` en `/nope` et faites un apply : la sonde de vivacité de la révision appelle toujours `/`. C'est le champ inactif, démontré ainsi.
- Redémarrez l'instance (toute nouvelle révision) et surveillez le test de disponibilité : il peut échouer pendant la première ou les deux premières minutes lorsque les services groupés démarrent.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- Ne raccourcissez pas `liveness_probe.initial_delay_seconds` bien en deçà de 240 s : un échec de vivacité redémarre le conteneur, et un conteneur redémarré a un `/data` vide.
- `/builder` est desservi par le serveur principal de Budibase ; `/api/system/status` et `/health` le sont par le processus de travail (worker), de sorte qu'un contrôle sur ces derniers peut réussir alors que le serveur principal est arrêté (observé sur la variante GKE, le 2026-09-11).

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis et l'impact de la configuration d'un mot de passe.

**Vous allez :** lire les variables Redis injectées · changer le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge conjointement Redis). **Lisez la note concernant Budibase sous *Attention (Watch out for)* avant de faire l'apply.**

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis. Budibase intègre son propre serveur Redis interne dans l'image tout-en-un et n'utilise pas cette option ; laissez à false. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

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
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-9}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-12}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.
- **Budibase intègre son propre Redis** à l'intérieur du conteneur (son mot de passe est le `REDIS_PASSWORD` généré), de sorte que `enable_redis` a pour valeur par défaut `false` et doit le rester. Les services de Budibase localisent Redis via `REDIS_URL` ; le fait qu'un `REDIS_URL` injecté par ce groupe supplante ou non celui intégré n'a *pas été testé*. Ne lancez ce lab que pour lire les variables et annulez l'opération immédiatement — l'apply crée une nouvelle révision, ce qui réinitialise de toute façon les données de Budibase.

*Vérifié sur `App_CloudRun`, variables injectées ; non réexécuté sur Budibase.*

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

`REDIS_URL` revient et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

**Mise à jour (Update)** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-10}

- Lisez les métadonnées d'un secret (`gcloud secrets describe "$JWT_SECRET_ID" --project="$PROJECT"`) et trouvez son entrée dans l'Explorateur de journaux (Logs Explorer) — les entrées d'accès aux données n'existent que si la journalisation d'audit est activée. N'imprimez pas les identifiants internes de Budibase.

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

*Vérifié sur `App_CloudRun`, journalisation d'audit et chemin d'exclusion VPC-SC ; non réexécuté sur Budibase.*

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente qui est saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs de l'instance min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job** que vous avez ajouté (Lab 13) : `gcloud run jobs execute "$SERVICE-<job>" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également relancés à chaque **Mise à jour (Update)**. Budibase n'a pas de jobs de base de données.

6. **Exportez vos applications Budibase avant toute mise à jour (Update)** (Lab 7) : chaque nouvelle révision démarre avec un Budibase vide.

7. **Attention aux quotas régionaux.** Un service toujours actif (always-on) retient le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Mise à jour (Update)** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de comptabiliser `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-status-check\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou 404 du trafic entrant (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreur 502 juste après un déploiement ou un redémarrage, alors que la révision est `Ready` :** attendu pendant une minute ou deux — la sonde de démarrage TCP réussit avant que les services groupés de Budibase ne soient prêts (Tâche 2).
- **Les applications et les autres utilisateurs ont disparu :** une nouvelle révision ou une instance remplacée a démarré avec un `/data` vide (Vue d'ensemble). Il n'y a aucun problème avec le déploiement ; réimportez les applications exportées.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **L'application a perdu son URL Redis :** le paramétrage de `redis_auth` supprime `REDIS_URL` (Lab 21).
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` par le biais du front-end ; utilisez `/builder` (Lab 14). Aucun test de disponibilité du tout : `min_instance_count` a été abaissé à 0 (Lab 4).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run
(et avec lui toutes les données Budibase), les secrets Secret Manager, les buckets GCS, les jobs Cloud Run
et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le
registre partagé) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `budibase-lab-secret` que vous avez créé | `gcloud secrets delete budibase-lab-secret --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Remarques spécifiques à Budibase pour les tâches 3 à 6 {#budibase-specific-notes-for-tasks-36}

- **Éphémère par conception.** Chaque nouvelle révision, remplacement d'instance ou redémarrage pour dépassement de mémoire (out-of-memory)
  démarre avec un `/data` vide : aucune application, aucune donnée, et l'administrateur avec le mot de passe de
  Secret Manager à nouveau. Exportez les applications depuis le builder
  avant toute **Update** (Mise à jour), et utilisez la variante GKE pour tout ce que vous conservez.
- **Ne faites jamais pivoter les identifiants internes.** `INTERNAL_API_KEY`, `JWT_SECRET`, les clés MinIO,
  `API_ENCRYPTION_KEY`, `REDIS_PASSWORD` et `COUCH_DB_PASSWORD` sont générés une seule fois
  (`secret-<tenant><hash>-budibase-…`) ; l'ajout d'une version de secret rendrait illisibles les données chiffrées avec
  l'ancienne valeur sur toute variante qui conserve ses données.
- **Premier administrateur.** Budibase crée `admin_email` avec le mot de passe de Secret Manager lorsqu'il
  démarre sans utilisateur. Un mot de passe modifié dans Budibase reste valable jusqu'à la prochaine révision.
- **Démarrage lent et trompeur.** Attendez-vous à une erreur 502 pendant une minute ou deux après chaque démarrage alors que la révision
  indique déjà `Ready` ; lisez les logs pour voir les processus pm2 démarrer avant d'agir.
- **Mises à niveau.** Modifiez `application_version` (Lab 3) ; le wrapper est recompilé par Cloud Build.
- **Suppression (Tear-down).** La suppression du déploiement supprime les buckets (`force_destroy`) et les secrets.
  Il n'y a pas de base de données à exporter.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne s'affichent jamais dans le formulaire ; la plateforme les définit. Beaucoup ne sont déclarés que pour refléter le socle : `Budibase_CloudRun/main.tf` ne les transmet pas, donc leur modification n'a aucun effet — ces lignes le signalent.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. |
| `credit_cost` | `300` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `false` | **No** (Non) | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **No** (Non) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes (Oui) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Yes (Oui) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Yes (Oui) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | `""` | Yes (Oui) | **Inert: declared but never read by this module or the foundation** (Inerte : déclaré mais jamais lu par ce module ou le socle) (aucune variable Elasticsearch ne parvient à Budibase). Point de terminaison (endpoint) HTTP Elasticsearch pour la recherche en texte intégral de Budibase. Définissez-le sur la sortie elasticsearch_endpoint provenant de Elasticsearch_GKE (par exemple, 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Yes (Oui) | **Inert: declared but never read by this module or the foundation** (Inerte : déclaré mais jamais lu par ce module ou le socle) (aucune variable Elasticsearch ne parvient à Budibase). Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à faux (false). |
| `elasticsearch_password_secret` | `""` | Yes (Oui) | **Inert: declared but never read by this module or the foundation** (Inerte : déclaré mais jamais lu par ce module ou le socle) (aucune variable Elasticsearch ne parvient à Budibase). ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant que elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté en tant que ELASTICSEARCH_PASSWORD et le socle accorde à la charge de travail le rôle secretAccessor sur le SA. Laissez vide pour un cluster non authentifié. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | **Non transmis ; le socle reçoit à la place `display_name` (Lab 3).** Nom lisible par l'homme pour l'interface utilisateur de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Oui | **Non transmis ; la description du service provient à la place de `description` (Lab 3).** Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | **Non transmis par cet enrobeur — la valeur par défaut du socle s'applique.** Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Yes (Oui) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle de sidecar tel qu'un Redis, un worker ou un proxy dédié). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Conteneurs SIDECAR au sein du même pod, ajoutés au MÊME service Cloud Run que l'application principale (révision multiconteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). Le conteneur principal (ingress) démarre après chaque sidecar dont startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation réécrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome. |
| `network_name` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** CIDR du sous-réseau primaire du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de volume Cloud Run utilisé pour le montage NFS. À surcharger lorsqu'un déploiement nécessite un second partage NFS avec un nom de volume distinct (par ex., 'nfs-data-volume', 'nfs-media-volume'). |
| `sql_instance_name` | `""` | **No** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | `"crappdb"` | Yes | **Non transmis por ce wrapper — la valeur par défaut du socle s'applique.** Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex., 'app_db'). REMARQUE : cette valeur ne donne PAS son nom à la base de données. Les deux socles dérivent le véritable nom de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex., 'app_user'). REMARQUE : cette valeur ne donne PAS son nom à l'utilisateur de la base de données. Les deux socles dérivent le véritable utilisateur du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Permet l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés depuis la configuration du module d'application lors d'un appel depuis un wrapper. |
| `postgres_extensions` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Permet l'installation des plugins MySQL listés dans mysql_plugins après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante MySQL. Utilisé uniquement pour la validation des entrées. |
| `mysql_plugins` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez cette valeur au moins sur le temps d'attente de la tâche du job (max_retries + 1), plus une marge. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajoutez des destinataires d'alertes et des libellés de coût, et exécutez Budibase sous son propre compte de service afin qu'aucune autre application ne puisse lire ses identifiants internes |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et mise à l'échelle | Comprenez pourquoi Budibase s'exécute sur une seule instance toujours active de 4 vCPU / 8 GiB, et quel est l'impact de la mise à l'échelle ou d'une nouvelle révision sur ses données |
| Lab 5 — Ingress, VPC et IAP | Contrôlez qui peut accéder à l'URL `run.app` et ajoutez une authentification Google en amont de Budibase |
| Lab 6 — Variables d'environnement et secrets | Injectez des variables d'environnement en clair et provenant de Secret Manager, et observez les valeurs nommées avec des identifiants migrées automatiquement vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Découvrez ce que copie la sauvegarde planifiée lorsqu'il n'y a pas de base de données, et ce qui protège une application Budibase |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Découvrez pourquoi les scripts SQL personnalisés sont refusés sur Budibase, qui ne possède pas de base de données SQL |
| Lab 10 — Cloud Armor, Domaines & Artifact Registry | Placer Budibase derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Ajouter un bucket et un point de montage GCS Fuse, et comprendre pourquoi aucun des deux ne peut stocker `/data` de Budibase |
| Lab 12 — Back-end de base de données | Comprendre la configuration « sans base de données » de Budibase et les vérifications au moment du plan qui garantissent sa cohérence |
| Lab 13 — Jobs & Tâches planifiées | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui vérifie l'endpoint de statut de Budibase |
| Lab 14 — Observability & Health | Lire les sondes de Budibase, comprendre pourquoi la révision est Ready avant l'application, et ajouter un test de disponibilité (uptime check) et une alerte personnalisée |
| Lab 21 — Cache Redis | Voir exactement quelles variables Redis le module injecte, et comment la définition de `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
