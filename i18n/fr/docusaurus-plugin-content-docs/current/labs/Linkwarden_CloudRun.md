---
title: "Linkwarden on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Linkwarden sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Linkwarden_CloudRun.md @ 3ab7d334 sha256:eaac476d21b5 -->

# Linkwarden on Cloud Run — Guide de lab {#linkwarden-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Linkwarden_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (Tâches 1 à 2) environ 40 à 50 minutes, la plus grande partie consistant à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

Linkwarden est un gestionnaire de favoris auto-hébergé et open source qui **archive** également chaque page enregistrée — une capture d'écran, un PDF, une copie lisible et un instantané HTML en un seul fichier —, de sorte que les liens restent lisibles même après la disparition de l'original. Le module **Linkwarden on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) à l'écoute sur le port 3000, adossé à Cloud SQL pour PostgreSQL 15. Il s'agit d'une fine surcouche : les éléments spécifiques à Linkwarden proviennent de la configuration de l'application Linkwarden partagée — une image personnalisée construite à partir de `ghcr.io/linkwarden/linkwarden` (tag `application_version`, valeur par défaut `latest`) dont le point d'entrée assemble le fichier `DATABASE_URL` de Prisma à partir des variables `DB_*` de la plateforme et définit `NEXTAUTH_URL`, puis exécute la commande propre à l'image, le job `db-init` qui crée le rôle et la base de données, ainsi qu'un secret généré injecté sous le nom `NEXTAUTH_SECRET`. Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Deux aspects de cette application façonnent le module :

- **Le worker d'archivage s'exécute dans le même conteneur que le serveur web.** La commande de l'image applique les migrations Prisma, puis démarre deux processus avec `concurrently` : le serveur web Next.js et `worker.ts`, qui interroge PostgreSQL pour trouver les liens à archiver et pilote une instance de Chromium sans tête (headless) intégrée. C'est pourquoi le module maintient une réplica active avec un vCPU alloué en permanence — sans instance, rien n'est archivé.
- **Les archives sont des fichiers conservés dans un bucket.** La surcouche monte `gcs-$SERVICE-storage` avec GCS Fuse sur `/data/data`, le dossier dans lequel les processus web et worker de Linkwarden écrivent tous les deux. Les liens, les utilisateurs et les collections se trouvent dans PostgreSQL.

Ce lab consiste à exploiter le **module Cloud Run et la plateforme Google Cloud**, et non les fonctionnalités de favoris de Linkwarden. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, incluant la première connexion et un lien archivé. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploitation, observation, dépannage et suppression (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Linkwarden avec les valeurs par défaut, se connecter, archiver un lien et trouver chaque ressource créée | 30-40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Linkwarden sous son propre compte de service au lieu de celui partagé par le tenant | 20-25 min | Non | Barrière (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler (pin) `application_version` au lieu de `latest`, et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le vCPU/la mémoire pour le serveur web, le worker d'archivage et Chromium sans tête, maintenir le worker actif et répartir le trafic entre les réplisas | 30-40 min | Non (la valeur par défaut maintient déjà une réplica active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de Linkwarden | 15-30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, voir les valeurs portant des noms d'identifiants basculer automatiquement dans Secret Manager, et affiner le worker d'archivage | 20 min | Négligeable | Aucune |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et voir quel fichier une restauration lit réellement | 20-30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + token ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20-30 min | Non | Télécharger deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN en amont de Linkwarden, sur un domaine nip.io ou personnalisé | 30-45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un second point de montage GCS Fuse sans perdre le montage des archives, et prouver que les archives survivent à une nouvelle révision | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Linkwarden, voir quels paramètres les nomment réellement et exécuter une rotation automatique des mots de passe de bout en bout | 30-40 min | Faible | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation chaîné et un job planifié qui indique la taille du bucket d'archives | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes HTTP de Linkwarden sur `/`, voir quelles variables de sonde sont actives et créer un test de disponibilité ainsi qu'une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir quelles variables Redis le module injecterait et pourquoi Linkwarden n'en a pas besoin | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de mettre en place un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20-30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Linkwarden depuis la plateforme RAD, vous connecter, archiver un lien et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours, et prouver que chaque modification a pris effet en consultant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépannage et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des éléments des labs de fonctionnalités — se modifient par la suite via **Mettre à jour** (**Update**) sur la page du déploiement, après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `AUTH_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Déploiements** (**Deployments**), ouvrez votre déploiement, cliquez sur **Mettre à jour** (**Update**), cochez **Activer le mode avancé** (**Enable advanced mode**) pour afficher tous les groupes, modifiez les paramètres indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme compatibles avec les mises à jour (colonne **Mise à jour sécurisée** (**Update-safe**) dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** déclenche un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Appliquer* du lab avant de confirmer. Lorsque l'option **Appliquer la mise à jour sécurisée** (**Enforce Update Safe**) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou en action.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Retour arrière** (**Revert**) avant de démarrer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply vert prouve uniquement que Terraform s'est terminé. Chaque étape de *vérification* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne sont jamais affichées dans le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **Linkwarden (Cloud Run)** dans la liste des **Modules de plateforme** (**Platform Modules**), et choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Déployer le module** (**Deploy Module**). Examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (**Confirm**)). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image Linkwarden dans Cloud Build, crée le mot de passe de la base de données et le secret `NEXTAUTH_SECRET`, exécute le job `db-init` (il crée le rôle et la base de données et attribue le schéma `public` à ce rôle), crée le bucket de stockage et démarre le service. À chaque démarrage, l'image applique les migrations Prisma de Linkwarden avant le démarrage du serveur web et du worker, ce qui explique pourquoi la sonde de démarrage (startup probe) autorise plusieurs minutes. Les premiers deploys prennent environ **20 à 35 minutes** (Cloud SQL et la compilation de l'image monopolisent l'essentiel du temps ; les deux sont ignorés lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~linkwarden" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   AUTH_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~linkwarden-nextauth-secret" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "Auth secret: $AUTH_SECRET"
   ```

La base de référence avec les valeurs par défaut : 2 vCPU / 2 Go, une instance maintenue au chaud (`min_instance_count = 1`) avec un processeur alloué en tout temps (`cpu_always_allocated = true`) afin que le worker d'archivage continue de fonctionner, jamais plus d'une instance (`max_instance_count = 1`), des sondes de démarrage HTTP et de vivacité sur `/`, la socket Cloud SQL montée sur `/cloudsql` (Linkwarden ne l'utilise pas sur Cloud Run — voir le Lab 12), aucun partage NFS ni Redis, et trois buckets : `gcs-$SERVICE-storage` (créé par la configuration de Linkwarden et monté sur `/data/data` pour les archives), `gcs-$SERVICE-data` (l'entrée `storage_buckets` par défaut, non utilisée par Linkwarden) et `gcs-$SERVICE-backups` (exportations de bases de données). Le secret `NEXTAUTH_SECRET` porte le nom du tenant plutôt que celui du service : `secret-<tenant prefix>-linkwarden-nextauth-secret`.
Une instance à 2 vCPU toujours chaude est facturée en continu ; le Lab 4 explique cet arbitrage.

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Mise à jour sécurisée | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex., prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$SERVICE_URL/"
   ```

   Attendez-vous à `200` et à une taille non triviale. L'enregistrement Cloud Run consigne un succès sans le code d'état ; les enregistrements GKE ont mesuré `200` sur `/`, qui est également le chemin de sonde du module. Linkwarden ne possède pas de point de terminaison de santé public dédié utilisé par ce module.

2. Lisez ce que le point d'entrée a composé au démarrage (il l'affiche avant d'exécuter la commande de l'image) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -A4 "cloud-entrypoint"
   ```

   Attendez-vous à ce que `DATABASE host` = l'**IP privée** Cloud SQL (et non la socket — voir le Lab 12), `NEXTAUTH_URL` = l'URL `run.app` du service suivie de `/api/v1/auth` (le suffixe requis par Linkwarden pour ses rappels de connexion), `PORT : 3000` et `DISABLE_BROWSER: false`. Le journal affiche ensuite la migration Prisma, ainsi que le démarrage des processus `web` et `worker`.

3. **Connectez-vous** en tant que `siteadmin` avec le mot de passe généré, puis modifiez-le :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~linkwarden.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les inconnus ne peuvent pas créer de compte. L'administrateur ajoute les personnes dans l'administration des utilisateurs.

4. **Archiver un lien — le test réel.** Ajoutez un signet pour n'importe quelle page publique et attendez que le worker le traite (de quelques secondes à quelques minutes ; jusqu'à `archive_take_count` liens par lot). La vue détaillée du lien s'enrichit d'une capture d'écran, d'un PDF et d'une copie lisible. Recherchez ensuite les fichiers dans le bucket :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/archives/" | head -20
   ```

   Sur GKE, la même configuration a généré les objets `archives/<collection>/<link>.pdf`, `.jpeg`, `_readability.json` et `.html`, ainsi qu'un aperçu sous `archives/preview/`. L'archivage sur Cloud Run ne figure pas dans l'enregistrement réutilisé, c'est donc à cette étape que vous le découvrirez ; la Tâche 5 indique la marche à suivre si rien n'apparaît.

5. Vérifiez ce que le module a fourni à Linkwarden :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_IP','DB_NAME','DB_USER','DB_PASSWORD','NEXTAUTH_SECRET','DISABLE_BROWSER','ARCHIVE_TAKE_COUNT','NEXT_TELEMETRY_DISABLED','CLOUDRUN_SERVICE_URL')})"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "bucketName|mountPath"
   ```

   Attendu : `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le socle (et non `linkwarden`) ; `DB_PASSWORD` et `NEXTAUTH_SECRET` sont des références de secrets ; `DISABLE_BROWSER = false`, `ARCHIVE_TAKE_COUNT = 5` ; et le bucket de stockage monté sur `/data/data`. `DATABASE_URL` et `NEXTAUTH_URL` ne se trouvent pas sur la révision — le point d'entrée les construit au démarrage, c'est pourquoi l'étape 2 les lit à partir du journal.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Linkwarden avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20–25 min · **Coût :** nul · **Prérequis / configuration externe :** la barrière nécessite
`roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être
accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM et d'alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application avec SON PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles de réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer de compte sur un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle de refus IAM (deny policy) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes pouvant toujours accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : la personne qui le déploie et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "knowledge" } # lowercase keys/values
dedicated_service_account_id = "linkwarden-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications de libellés sur les ressources existantes et à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: linkwarden-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~linkwarden-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Linkwarden still works under the new identity (its secret, the database and the storage bucket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le
  compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du tenant ; le compte dédié
  est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la règle IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$AUTH_SECRET" --project="$PROJECT"`.
- **Barrière (procédure pas à pas en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le
  plan sonde d'abord les permissions de l'identité de déploiement ; si `iam.denyAdmin` ou `tagAdmin` est
  manquant, il **échoue au moment du plan** avec un message indiquant la permission manquante, avant
  qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux
  ressources de l'application et une règle de refus qui bloque tous les principaux à l'exception du compte dédié et de
  `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération
  pendant une période creuse. Le vider remet Linkwarden sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le
  compte partagé du tenant ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.
- Après le basculement, enregistrez un nouveau lien et vérifiez qu'il est archivé : le compte dédié doit pouvoir
  écrire dans `gcs-$SERVICE-storage`, ce qui n'est sollicité que lorsque le worker écrit un fichier.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Le retour en arrière du compte crée une nouvelle révision s'exécutant en tant que compte partagé ; le compte dédié
est supprimé par l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** versionner délibérément Linkwarden et tracer un changement de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · découvrir où vont le nom d'affichage et la description · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"linkwarden"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager. (ex. : 'linkwarden') |
| `display_name` | `"Linkwarden"` | Yes | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme. (ex. : 'Linkwarden') |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif de l'application. (ex. : 'Gestionnaire de favoris auto-hébergé Linkwarden sur Cloud Run') |
| `application_version` | `"latest"` | Yes | Tag de l'image Linkwarden. Incrémentez pour déclencher la construction d'une nouvelle image et une révision. Linkwarden publie un véritable tag 'latest' en amont. (ex. : 'latest', 'v2.10.2') |

**Ce que fait réellement chaque paramètre dans ce module.**

- `application_version` est le tag `ghcr.io/linkwarden/linkwarden` à partir duquel l'image est construite (il
  devient l'argument de build `LINKWARDEN_VERSION`). La valeur par défaut `latest` suit l'amont, de sorte que deux
  builds séparés de plusieurs semaines peuvent exécuter différentes versions de Linkwarden.
- `display_name` nomme le tableau de bord de surveillance du déploiement (créé lorsque la surveillance est
  configurée — `support_users` du Lab 2 ou Lab 14).
- `description` devient la description du service Cloud Run.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<a Linkwarden release tag>"   # e.g. a vX.Y.Z tag published for linkwarden/linkwarden; was "latest"
description         = "Linkwarden bookmarks and page archive (lab)"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** (update) avec le mode avancé. Le changement de version exécute Cloud Build (environ 5 à 10 minutes) et
crée une nouvelle révision ; lors de son premier démarrage, Linkwarden applique toutes les nouvelles migrations Prisma. Rien
n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
```

Attendez-vous à une nouvelle référence d'image (ou condensé/digest), à une nouvelle révision à 100 %, à votre description et à un
Linkwarden répondant toujours par 200 à `/`. Vos liens sont toujours là (ils sont dans Cloud SQL), de
même que leurs archives (elles sont dans le bucket de stockage, pas dans la révision).

#### Pour aller plus loin {#explore-further-1}

- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction (rebuild) nécessite un
  changement de version.
- Avec `latest`, lisez le **condensé (digest)** de l'image à partir de la révision plutôt que de faire confiance au tag
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le
  formulaire n'émet aucun avertissement. Les deux sont intégrés dans chaque nom de ressource ; un changement crée un nouveau service,
  une nouvelle base de données, un nouveau secret et un nouveau bucket de stockage, tout en rendant orphelins les anciens — y compris toutes les archives.
- Une rétrogradation (downgrade) n'est pas prise en charge par les migrations Prisma ; effectuez une sauvegarde (Lab 7) avant de déplacer
  `application_version` dans un sens ou dans l'autre.

#### Rétablir {#revert-1}

```hcl
application_version = "latest"
description         = "Linkwarden - self-hosted bookmark manager with full-page archiving"
```

Le retour à `latest` déclenche un nouveau build.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Linkwarden pour son serveur web, son worker d'archivage et le processus Chromium sans interface graphique (headless),
> maintenir le worker en activité et déployer en toute sécurité avec le fractionnement du trafic.

**Vous allez :** augmenter la mémoire pour l'archivage · plafonner le nombre d'instances · étiqueter et fractionner le trafic entre
les révisions · comprendre pourquoi l'instance chaude est présente · voir quels champs de runtime sont dynamiques.
**Durée :** 30 à 40 min · **Coût :** un peu plus de mémoire ; la valeur par défaut facture déjà une instance à 2 vCPU
en continu (`min_instance_count = 1` avec processeur toujours alloué) ·
**Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | **Non** | Détermine comment l'image de conteneur est sourcée. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour compiler une image modifiée à partir du code source à l'aide de Cloud Build. |
| `container_image` | `""` | Oui | URI complet de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Linkwarden par défaut. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. L'archivage par Chrome headless (capture d'écran/PDF/monolith) s'exécute DANS le même processus que le serveur web. Allouez donc au moins 2 vCPU pour un archivage réactif en parallèle du traitement normal des requêtes. (ex. : '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. 2 Gi minimum — Chromium headless intégré (Playwright) nécessite une réelle marge de manœuvre en plus du serveur web Next.js et du processus worker d'archivage, qui s'exécutent tous les deux dans ce même conteneur. Passez à 4 Gi si les charges de travail lourdes de type PDF/capture d'écran provoquent des erreurs OOM (même logique de dimensionnement documentée pour la mémoire minimale de Chromium headless dans Crawl4AI). (ex. : '2Gi') |
| `cpu_always_allocated` | `true` | Oui | Lorsque défini sur true, le processeur est alloué à tout moment (cpu_idle=false, facturation basée sur l'instance). Défini par défaut sur TRUE pour Linkwarden : le worker d'archivage en arrière-plan du conteneur (worker.ts, exécuté via `concurrently` en même temps que le serveur web Next.js) doit continuer à traiter la file d'attente d'archivage entre les requêtes. Une facturation basée sur les requêtes réduirait le processeur du worker à ~0 en cas d'inactivité. Maintenez à true avec min_instance_count>=1. |
| `container_resources` | `null` | Oui | Limites de ressources CPU et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (ex. : '2000m'). memory_limit est spécifié en Mi ou Gi (ex. : '4Gi'). Lorsqu'elle est définie, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneurs Cloud Run à garder en cours d'exécution. Linkwarden utilise 1 par défaut pour que le worker d'archivage en arrière-plan (worker.ts) continue de tourner entre les requêtes ; une mise à l'échelle à zéro (0) arrêterait l'archivage en arrière-plan. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneurs Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coûts. Doit être supérieur ou égal à min_instance_count. Par défaut 1 : chaque conteneur exécute le worker d'archivage de Linkwarden, donc avec plus d'un conteneur, le même lien pourrait être archivé plusieurs fois. N'augmentez cette valeur que si vous l'acceptez. (ex. : 1) |
| `container_port` | `3000` | Oui | Port TCP sur lequel Linkwarden (Next.js) écoute à l'intérieur du conteneur. Par défaut : 3000. |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé). |
| `timeout_seconds` | `300` | Oui | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (ex. : 300) |
| `enable_cloudsql_volume` | `true` | Oui | Intègre un sidecar Cloud SQL Auth Proxy pour des connexions sécurisées par socket Unix PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met l'image de conteneur en miroir dans Artifact Registry avant le déploiement. Toujours activé pour Linkwarden (image GHCR). |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour les déploiements canary. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. (ex. : 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (ex. : '/cloudsql') |

**Notes spécifiques au module.** Le worker d'archivage s'exécute à l'intérieur de ce conteneur, à côté du serveur web, et archive avec un Chromium headless — le CPU et la mémoire sont donc partagés entre les trois, et
`min_instance_count = 1` avec `cpu_always_allocated = true` est ce qui maintient le worker en vie et
actif entre les requêtes. `container_image_source = "prebuilt"` déploierait l'image en amont
sans le point d'entrée de ce module, qui est ce qui assemble `DATABASE_URL` et `NEXTAUTH_URL` —
conservez `custom`. `container_port` doit rester `3000`. `container_resources`, lorsqu'il est défini, remplace
`cpu_limit` et `memory_limit`.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "2000m"   # web server, worker and Chromium share it
memory_limit        = "4Gi"     # the module's advice when archiving heavy pages runs out of memory
min_instance_count  = 1         # keeps the archiving worker alive (the default)
max_instance_count  = 2         # opt-in, up from the default of 1 (see "Watch out for")
timeout_seconds     = 600
service_labels      = { tier = "bookmarks" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '2'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre libellé et
votre annotation. Vérifiez ensuite qu'une instance reste chaude : attendez 20 minutes sans trafic et chronométrez une requête — elle doit répondre rapidement au lieu de subir un démarrage à froid. Enregistrez un lien et vérifiez qu'il est archivé sans que vous ayez à garder la page ouverte.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / canary.** Listez les révisions, puis envoyez 10 % sur la plus récente et conservez 90 % sur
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
  chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, font échouer le plan.
- **CPU basé sur les requêtes avec une instance chaude.** Configurez `cpu_always_allocated = false` mais conservez
  `min_instance_count = 1` : l'instance reste active, mais le processeur est bridé entre les requêtes. Ainsi,
  le worker — et Chromium affichant une page — s'exécutent avec presque aucun CPU une fois que votre requête a reçu
  une réponse. Enregistrez quelques liens et comparez le temps d'archivage. Avec `min_instance_count = 0`,
  l'instance est supprimée après environ 15 minutes d'inactivité et rien n'est archivé jusqu'à ce que la requête suivante n'en lance une. Aucune de ces options n'a été mesurée sur ce module.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` en dessous de `2Gi` : la description du module indique 2 Gio comme minimum pour le serveur web,
  le worker et Chromium réunis.
- `container_port` doit rester à 3000 ; Linkwarden y écoute.
- Conservez `execution_environment = "gen2"` : le point de montage des archives est GCS Fuse, que la gen1 ne
  prend pas en charge.
- `min_instance_count = 1` est ce qui rend le test de disponibilité (uptime check) du lab 14 possible ; le remettre à 0
  supprime ce test.
- Chaque instance exécute son propre worker, tous interrogeant la même base de données. Avec plus d'une
  instance, le même lien peut être archivé plusieurs fois. C'est pourquoi `max_instance_count`
  vaut 1 par défaut. Ce lab l'augmente intentionnellement ; le retour arrière le remet en l'état.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "2Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière crée une révision supplémentaire et arrête la facturation en continu.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quelles réseaux peuvent atteindre l'URL `run.app` de Linkwarden et exiger une
> connexion Google avant que quiconque n'affiche la page de connexion de Linkwarden.

**Vous allez :** restreindre l'ingress et observer le 404 distinct · choisir un mode d'egress · lire (ou
appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration
externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans
la Cloud Console (APIs & Services → OAuth consent screen) — gcloud ne peut plus en créer sur les nouveaux
projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic peuvent atteindre le service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé à travers le VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés à accéder via l'IAP. (ex. : ['group:support@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Aucun nouveau changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée sur `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Linkwarden.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Barrières de sécurité (guardrails), sans marque :** définissez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : activer l'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Linkwarden accessible
  par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Linkwarden via Cloud NAT —
  y compris chaque page que le worker récupère pour l'archiver. Vérifiez que le service renvoie toujours 200 et qu'un
  nouveau lien est toujours archivé.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission invoker manquante ; la propre page 404
  de Linkwarden = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- L'IAP ajoute une connexion en amont de Linkwarden ; Linkwarden exige toujours sa propre connexion derrière.
- L'IAP se place également en amont de l'API de Linkwarden, de sorte que les extensions de navigateur et les applications mobiles qui l'appellent
  avec un jeton d'accès ne peuvent pas passer. Non testé sur ce module.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver l'IAP restaure la liaison d'invocation publique.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre de manière sécurisée la configuration et les identifiants à Linkwarden, observer le module
> empêcher les valeurs ressemblant à des identifiants d'apparaître en texte clair, et ajuster le worker d'archivage.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · regarder une
variable au nom d'identifiant être convertie automatiquement en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run. À utiliser pour la configuration Linkwarden non sensible. (ex. : &#123; NEXT_PUBLIC_DISABLE_REGISTRATION = "false" }) |
| `disable_browser` | `false` | Oui | Définit DISABLE_BROWSER, ignorant toutes les tâches d'archivage dépendant du navigateur (capture d'écran/PDF/monolith) — les fonctionnalités de métadonnées/tags/collections de liens continuent de fonctionner. Utile comme solution de repli si le bac à sable gVisor de Cloud Run a du mal à lancer le navigateur sans tête (headless Chrome) groupé (une classe de risque similaire à l'incompatibilité documentée Prowlarr s6-overlay/gVisor) — vérifiez en direct avant de supposer que cela est nécessaire. |
| `archive_take_count` | `5` | Oui | Nombre de liens en file d'attente que le worker d'archivage en arrière-plan traite par lot (ARCHIVE_TAKE_COUNT). Des valeurs plus élevées archivent plus rapidement mais font monter en pic le processeur et la mémoire (instances Chrome sans tête simultanées) lors de chaque lot. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée non vide de `environment_variables` dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) dans Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer de secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

**Les deux paramètres Linkwarden de ce groupe.** `archive_take_count` devient `ARCHIVE_TAKE_COUNT`,
le nombre de liens en file d'attente que le worker prend par lot ; une valeur plus élevée archive plus rapidement mais exécute
plus de pages Chromium en même temps. `disable_browser = true` définit `DISABLE_BROWSER = true`, ce qui fait
ignorer au worker tout ce qui nécessite le navigateur — captures d'écran, PDF et instantanés HTML — tandis que
la sauvegarde, le taggage et les collections continuent de fonctionner. Les deux atteignent le conteneur lors de la révision suivante.

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce que les projets gérés par RAD exigent) :

```bash
printf 'lab-secret-value' | gcloud secrets create linkwarden-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                    = "UTC"
  LINKWARDEN_LAB_MARKER = "group-6"
  SMTP_PASSWORD         = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
archive_take_count                      = 2
secret_environment_variables            = { LINKWARDEN_LAB_SECRET = "linkwarden-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à un nouveau secret (pour `SMTP_PASSWORD`), à des attributions IAM sur les secrets et à une nouvelle révision.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|LINKWARDEN_LAB_MARKER|LINKWARDEN_LAB_SECRET|SMTP_PASSWORD|ARCHIVE_TAKE_COUNT|DISABLE_BROWSER)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Attendu : `TZ`, `LINKWARDEN_LAB_MARKER`, `ARCHIVE_TAKE_COUNT = 2` et `DISABLE_BROWSER = false`
ont des lignes `value:` en clair ; `LINKWARDEN_LAB_SECRET` et `SMTP_PASSWORD` ont des blocs `secretKeyRef`
(pas de texte en clair) ; un secret nommé `secret-$SERVICE-env-smtp-password-...` existe. `SMTP_PASSWORD` est
seulement là pour montrer la conversion.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et réappliquez : `SMTP_PASSWORD` apparaît désormais
  en texte clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le nommant (il n'échoue pas),
  et la révision échoue ensuite à démarrer car le secret ne peut pas être résolu.
- **Archiver sans navigateur.** Définissez `disable_browser = true`, enregistrez un nouveau lien, et vérifiez le
  bucket (Tâche 2, étape 4) : aucune nouvelle capture d'écran ni aucun PDF n'apparaît, tandis que le lien lui-même est sauvegardé.
- Ne **référencez pas** `NEXTAUTH_SECRET` ici. Le module l'injecte déjà à partir de son propre secret ;
  le remplacer déconnecte tous les utilisateurs.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus lorsqu'une instance démarre. L'ajout d'une nouvelle version d'un secret référencé n'atteint
  Linkwarden que lors de la révision suivante ou du redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec une réplication
  automatique (globale) est refusé par la politique de localisation.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
archive_take_count                      = 5
disable_browser                         = false
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete linkwarden-lab-marker --project="$PROJECT" --quiet`.

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de la base de données, en effectuer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le calendrier et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement et ce qu'une sauvegarde de base de données ne contient pas.
**Durée :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (par ex. '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (par ex. 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job ponctuel d'import de base de données lors du déploiement. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'import de sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (par ex. 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (par ex. 'sql', 'gz') |

**Ce que couvre une sauvegarde.** L'export de la base de données contient les utilisateurs, les collections, les liens et les tags. Les archives elles-mêmes — captures d'écran, PDF, instantanés HTML — sont des fichiers situés dans `gcs-$SERVICE-storage`, que l'export n'inclut pas. **Ce que lit une restauration.** L'import du socle lit `backup_file`, un nom de fichier simple situé dans le bucket de sauvegardes du module, de sorte que `enable_backup_import = true` restaure `gs://gcs-$SERVICE-backups/<backup_file>`. Rien n'y place automatiquement de fichier pour Linkwarden, vous devez donc d'abord télécharger le vôtre sous ce nom (consultez la section *Pour aller plus loin*).

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives de `backups/` datant de plus de 21 jours et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'export.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Sauvegarder également les archives.** Copier le bucket de stockage en même temps que l'export, par exemple `gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://<a bucket of yours>/linkwarden-archives/"`.
- **Restauration (lecture depuis le code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- Une base de données restaurée sans les fichiers d'archive correspondants donne des liens dont les archives sont manquantes.
- Activer `enable_backup_import` sans avoir préalablement téléchargé le fichier génère un job d'import sans fichier à lire, ce qui provoque l'échec de l'apply.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire pour le service, comprendre son rôle exact et appréhender (ou exécuter) le pipeline de build piloté par GitHub et de promotion via Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire ce paramètre depuis le service et ses éléments associés · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging, puis prod.
**Durée :** 20 min (Autorisation binaire) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (par ex. 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Personal Access Token GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait passer la CI/CD de déploiements Cloud Build directs à un pipeline Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (sans configuration externe) :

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

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` nécessite une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que si la politique du projet exige des attestations ; ceci est configuré dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image de la même manière que le chemin direct.
- Le token GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de Linkwarden dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts. Ce lab utilise le bucket par défaut `gcs-$SERVICE-data` du module, qui existe toujours et que Linkwarden n'utilise pas.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue nettement.
Ils utilisent leur propre table et ne touchent pas aux tables de Linkwarden :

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

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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

- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Linkwarden derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu
> d'applications web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à
Linkwarden sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Temps :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de
transfèrement globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active le WAF Cloud Armor devant un équilibreur de charge HTTPS mondial (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Yes | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. 7) |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir à 7 jours a laissé la politique du référentiel à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. (ex. 30)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir à 7 jours a laissé la politique du référentiel à la valeur de 30 fixée par Services_GCP. |

**Paramètres d'Artifact Registry dans ce groupe.** `max_images_to_retain`, `delete_untagged_images` et
`image_retention_days` décrivent le nettoyage des images de cette application. Sur une
fondation `Services_GCP`, les images résident dans le registre partagé que `Services_GCP` possède, que ces paramètres
ne peuvent pas purger ; ils n'ont pas été testés lors du test de référence.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (politique de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de transfèrement) et à une modification du trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Linkwarden through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                  # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un bannissement basé sur le débit, et les deux
URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `links.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["links.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN sur un élément statique : copiez une URL `/_next/static/…` depuis la source de la page et exécutez
  `curl -sI "https://$LB_HOST/<that path>" | grep -i -E "age|cache"` sur des requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles du WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant d'en déduire que la politique ne fonctionne pas.
- **Les rappels de connexion (sign-in callbacks) pointent toujours vers l'URL `run.app`.** Le point d'entrée définit `NEXTAUTH_URL` sur
  l'URL du service plus `/api/v1/auth`, et Cloud Armor ferme cette URL. Définissez
  `NEXTAUTH_URL = "https://<your LB host>/api/v1/auth"` dans `environment_variables` (Lab 6) — le
  point d'entrée conserve une valeur que vous avez définie, et le suffixe `/api/v1/auth` est requis. Non testé sur ce
  module.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la politique, le certificat et l'IP, et rétablit l'accès entrant (ingress) à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un deuxième montage GCS Fuse sans perdre le montage d'archives de Linkwarden, et prouver que les archives sont durables.

**Ce que vous allez faire :** ajouter un bucket et un deuxième montage GCS Fuse tout en réaffirmant le montage d'archives · effectuer une opération écriture-redémarrage-lecture sur une archive.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage du contenu archivé de Linkwarden. Par défaut à false — les captures d'écran, PDF et monolithes archivés de Linkwarden sont à la place conservés via un volume monté GCS (gcs_volumes, défini par défaut ci-dessous) par souci de simplicité ; ne passez à true que si vous avez besoin d'un stockage partagé POSIX entre plusieurs instances. |
| `nfs_mount_path` | `"/data/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté, lorsque enable_nfs est à true. (par ex. '/data/data') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Lorsqu'à true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Lorsqu'à true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

**Où Linkwarden stocke ses données.** Les utilisateurs, collections, liens et tags se trouvent dans PostgreSQL.
Les archives sont des fichiers sous `/data/data`, que le wrapper monte depuis `gcs-$SERVICE-storage` avec
GCS Fuse. Vos propres `gcs_volumes` sont ajoutés à ce montage ; seule une entrée avec
`mount_path = "/data/data"` prend sa place (lue à partir du code ; non réexécutée). Les archives sont écrites une seule fois sous forme de fichiers complets, ce que GCS Fuse gère bien. `gcs-$SERVICE-data` (provenant de `storage_buckets`) n'est pas utilisé par
Linkwarden.

**`enable_nfs`.** Sa valeur par défaut est `false`, et `nfs_mount_path` a pour valeur par défaut `/data/data` — le
même chemin que le montage d'archives. Sur GKE, son activation amène le plan à **remplacer** le volume GCS
par le partage NFS à ce chemin (mesuré lors d'un test précédent) : les archives déjà présentes dans le bucket y restent, mais Linkwarden ne les voit plus. Cette combinaison n'a pas été testée sur Cloud Run.
`nfs_instance_name` et `nfs_instance_base_name` n'ont d'importance qu'avec `enable_nfs = true`.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # added to the module's own /data/data mount; bucket_name empty = derived from storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec les deux volumes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-media, gcs-$SERVICE-storage and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-storage at /data/data, gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
```

**Écriture-redémarrage-lecture sur une archive.** Enregistrez un nouveau lien et attendez que sa capture d'écran ou son PDF
apparaisse dans l'interface utilisateur et dans `gs://gcs-$SERVICE-storage/archives/`. Forcez ensuite une nouvelle révision :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Ouvrez à nouveau le lien et visualisez le PDF : il doit toujours s'ouvrir. L'archive est un objet dans le
bucket, et non un fichier sur le disque de la révision, elle survit donc à chaque révision. (La **Mise à jour** suivante
supprime à nouveau la variable `LAB_RESTART` ; cela est inoffensif.) Un test précédent a prouvé la même chose sur GKE —
le PDF lu en retour était identique octet par octet après le remplacement du pod.

#### Explorer plus en détail {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Une entrée qui vous est propre à l'emplacement `/data/data` prend la place du montage d'archives : les anciennes archives disparaissent de
  l'interface utilisateur et les nouvelles vont dans votre bucket.
- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket et
  son contenu (`force_destroy` a pour valeur par défaut true). `gcs-$SERVICE-storage` provient de la
  configuration de Linkwarden, et non de cette liste, il est donc conservé.
- Ne déplacez pas `nfs_mount_path` et n'activez pas `enable_nfs` sans planifier une copie des archives.

#### Revenir en arrière {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data", location = "" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et rétablit le montage d'archives à la valeur par défaut du wrapper.

---

### Lab 12 — Backend de base de données (Group 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de Linkwarden, voir quels paramètres la nomment réellement et faire pivoter son mot de passe automatiquement sans casser Linkwarden.

**Ce que vous allez faire :** lire le nom de la base de données, l'utilisateur et l'hôte à partir de la révision · confirmer quelles variables
sont inertes · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30-40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Le schéma Prisma de Linkwarden requiert PostgreSQL. (par ex. 'POSTGRES_15') |
| `db_name` | `"linkwarden"` | Oui | Nom de la base de données PostgreSQL pour Linkwarden. (par ex. 'linkwarden') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"linkwarden"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Linkwarden. (par ex. 'linkwarden') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de la base de données généré aléatoirement. Plage valide : 16-64. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job de rotation automatisée du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex. 90) |

**`db_name` et `db_user` ne nomment rien.** Ils sont transmis à la configuration de
Linkwarden, mais le socle crée toujours la base de données et l'utilisateur sous des noms dérivés du
nom du service (`$SERVICE`, les tirets deviennent des underscores) et les injecte en tant que `DB_NAME` et
`DB_USER` ; le point d'entrée de Linkwarden construit `DATABASE_URL` à partir de ceux-ci. Laissez ces deux valeurs par défaut.
Les variables d'alias `DB_*` (`db_host_env_var_name` et les autres) sont des variables de câblage de plateforme dans
ce module (Annexe), et non sur le formulaire ; Linkwarden n'en a pas besoin.

**Comment Linkwarden accède à la base de données sur Cloud Run.** Pas par le socket. Le point d'entrée
se connecte en TCP à `DB_IP`, l'IP privée de l'instance, avec `sslmode=require` (chiffré, certificat de serveur
non vérifié), car un chemin de socket à l'intérieur d'une URL `postgresql://` casse l'URL. Par conséquent,
`DB_HOST` (le répertoire des sockets) et `enable_cloudsql_volume` ne font aucune différence pour Linkwarden
ici ; le module conserve le montage de socket uniquement pour que ses valeurs par défaut correspondent à la variante GKE.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute le job de rotation, un service de répartition, un déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_IP` = l'IP privée (l'adresse
réellement utilisée par le point d'entrée), `DB_NAME` et `DB_USER` égaux au nom du service avec
des underscores, et `DB_PASSWORD` en tant que référence de secret.

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne de fin de rotation (rotation-complete), une nouvelle version `ENABLED` et la précédente `DISABLED` (conservée
pour le retour arrière). Les instances lisent le mot de passe au démarrage — le point d'entrée de Linkwarden le place dans
`DATABASE_URL` une seule fois — forcez donc une nouvelle instance (appliquez une **Mise à jour** avec une modification inoffensive telle que
`environment_variables = { ROTATION_CHECK = "1" }`), puis connectez-vous et ouvrez vos liens : cette
page lit la base de données. Enregistrez également un lien, afin de tester la propre connexion du worker. Vérifiez le journal de révision pour détecter d'éventuelles erreurs de connexion Prisma :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "prisma|P1000|P1001|authentication"
```

La rotation s'exécute également selon son propre calendrier : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explorer plus en détail {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît
  (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste
  inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Cela écrit un
  nouveau mot de passe dans Secret Manager alors que la base de données détient toujours l'ancien. Réparez la situation en
  réexécutant le job de base de données idempotent :
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
  Utilisez `enable_auto_password_rotation` pour changer les mots de passe.
- **Ne modifiez pas `database_type`.** Linkwarden fonctionne uniquement sur PostgreSQL ; une vérification au moment du plan rejette
  MySQL, et `NONE` laisse Linkwarden sans base de données.

#### Revenir en arrière {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et
le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la
dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrents autour de Linkwarden sans perdre le
> job essentiel `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job nocturne qui
signale la taille du bucket d'archives · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des Cloud Run jobs exécutés pendant le déploiement pour initialiser Linkwarden. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes pour la maintenance de Linkwarden. |

Le seul job par défaut du module est `db-init` ; vos propres jobs s'exécutent à côté de lui. Linkwarden exécute lui-même ses
migrations Prisma au démarrage du conteneur, il n'y a donc pas de job de migration. Le worker d'archivage n'est pas non plus un
job : il s'exécute à l'intérieur du conteneur de service.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "archive-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /data/data && ls /data/data"]
  mount_gcs_volumes = ["storage"]                 # the archive volume, at its own mount path /data/data
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-archive-size` ainsi que le déclencheur du planificateur, et exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-archive-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-archive-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-archive-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the archive folder's size
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
planificateur est `ENABLED` avec votre cron, et l'exécution manuelle enregistre une taille dans les logs. Le socle monte un
volume GCS nommé dans un job au même chemin que sur le service, de sorte que le job voit `/data/data`
(à vérifier avec `gcloud run jobs describe "$SERVICE-archive-size" --project="$PROJECT" --region="$REGION" --format=export | grep -E "mountPath|bucketName"`).
Le montage du volume d'archives dans un job n'a pas été testé sur ce module ;
`gcloud storage du -s "gs://gcs-$SERVICE-storage"` donne le même nombre sans montage.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée du cron et réappliquez : le job du planificateur devient `PAUSED`.
- Lisez le log de `db-init` : il attend la base de données, crée ou met à jour le rôle, crée la
  base de données si elle est absente et accorde au rôle la propriété du schéma `public` afin que les propres
  migrations de Linkwarden puissent créer les tables.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en même temps que** le job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc faire le même travail.
- `script_path` est relatif au répertoire du module, comme indiqué.
- Les jobs d'initialisation contournent le point d'entrée du conteneur Linkwarden ; ce sont de simples conteneurs avec votre
  commande.
- Les Cloud Run Jobs ont besoin d'au moins 1 vCPU / 512Mo ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le `db-init` par défaut du module revient ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre comment les sondes de Linkwarden sont configurées, obtenir un test de disponibilité qui vous envoie
> une alerte et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · voir quelles variables de sonde sont dynamiques · créer
un test de disponibilité · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `min_instance_count >= 1`
pour le test de disponibilité (par défaut) et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Cloud Run. Linkwarden n'a pas de point de terminaison de santé dédié confirmé — utilise par défaut '/' avec un initial_delay/failure_threshold généreux pour absorber le démarrage à froid de Next.js ainsi que le lancement du navigateur headless Chrome/Playwright. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine quand le conteneur est prêt à recevoir du trafic après son démarrage. Le premier démarrage de Linkwarden exécute une migration Prisma ainsi qu'une initialisation headless Chrome/Playwright, qui augmentent toutes deux le temps de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. S'il échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont dynamiques.** `startup_probe` et `liveness_probe` atteignent le service.
`startup_probe_config` et `health_check_config` ne sont **pas utilisés** : le socle récupère ses sondes
depuis la configuration de Linkwarden, qui transporte `startup_probe` et `liveness_probe`. Toutes deux utilisent par défaut
**HTTP sur `/`** — la sonde de démarrage après 60 secondes, toutes les 15 secondes, jusqu'à 30 échecs (environ
huit minutes pour les migrations et le premier démarrage du serveur web) ; la sonde de vivacité toutes les 30
secondes, 3 échecs. Linkwarden n'a pas de point de terminaison de santé dédié que le module utilise, c'est donc `/` ;
les enregistrements GKE ont mesuré cela à 200.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4 (the default): a scale-to-zero service gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "linkwarden-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : une sonde de démarrage HTTP et une sonde de vivacité HTTP sur `/`, la sonde de vivacité ayant désormais
`periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/` par rapport à l'hôte du service (ou
au nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-linkwarden-request-volume`.
Dans la console, **Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions en
quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est délibéré — un
  test ciblant un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est hors ligne pendant qu'il dort, soit le maintient chaud
  et le facture silencieusement comme toujours actif. Sur ce module, cela arrête également le worker d'archivage.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — ce qui confirme quels champs
  sont dynamiques.
- Les sondes ne voient que le serveur web. Un worker mort laisse `/` répondre 200 tandis que les liens cessent
  d'être archivés ; surveillez plutôt les liens sans archives (Tâche 2, étape 4).

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité sur `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Ne raccourcissez pas la fenêtre de la sonde de démarrage : chaque démarrage applique des migrations avant que le serveur web
  n'écoute.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module transmettrait à Linkwarden concernant Redis et pourquoi ce déploiement n'en a pas besoin.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** l'IP interne du serveur NFS partagé, qui héberge aussi Redis (indiquée ci-dessous).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Active Redis. Linkwarden ne dispose d'aucune intégration Redis/BullMQ — son worker d'archivage en arrière-plan interroge PostgreSQL directement (par lots ARCHIVE_TAKE_COUNT, sans file d'attente externe). Laissez à false ; conservé uniquement pour des raisons de parité avec les variables du module socle. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Non utilisé par Linkwarden — conservé uniquement pour des raisons de parité avec les variables du module socle. |
| `redis_port` | `"6379"` | Yes | Port TCP du serveur Redis. (ex. '6379') |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le module socle injecte : tant que ce champ est vide, le module socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le module socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Linkwarden n'utilise pas Redis.** Son worker trouve les tâches à traiter en interrogeant PostgreSQL, et la configuration de Linkwarden ne définit aucune variable Redis. Le wrapper transmet toutefois ces quatre paramètres au module socle. Par conséquent, activer `enable_redis` pousse le module socle à injecter les variables `REDIS_*` dans la révision — ce que Linkwarden ignore. En raison de `enable_nfs = false`, la vérification du module au moment du plan nécessite un paramètre `redis_host` explicite lorsque vous activez Redis (l'enregistrement du test GKE a rencontré exactement ce cas de figure).

#### Étape 1 — Configurer {#step-1--configure-13}

```bash
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" \
  --format="table(name,networkInterfaces[0].networkIP,status)"   # the Redis host on a Services_GCP foundation
```

```hcl
enable_redis = true
redis_host   = "<the NFS server's internal IP>"
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après l'apply :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injected |
|---|---|
| `""` | `REDIS_HOST` = votre `redis_host`, `REDIS_PORT`, `REDIS_URL` = `redis://<host>:<port>` |
| set | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

Dans la configuration de base, la sortie est vide. `REDIS_HOST` correspond à l'adresse que vous avez définie ; Linkwarden continue de fonctionner car il ne lit pas ces variables.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true` avec `redis_host = ""` : le plan échoue, car `enable_nfs` est désactivé et le module requiert un hôte à injecter.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit uniquement `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur mais ne le modifient pas. Des valeurs erronées entraînent l'échec de la connexion de l'application, tandis que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
```

Les variables `REDIS_*` disparaissent de la révision et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20-30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier requiert `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne requiert rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Yes | Lorsque défini sur true, les violations VPC-SC sont journalisées mais ne sont pas bloquées. |
| `organization_id` | `""` | Yes | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **No** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

**Update** (~3-5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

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

2. **Mettez à l'échelle (scale)** en modifiant les valeurs d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service (service spec), de sorte que le dimensionnement est une modification de configuration, et non une édition manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Le maximum est fixé à 1 par défaut : chaque instance exécute le worker d'archivage de Linkwarden, de sorte qu'avec plusieurs instances, le même lien risque d'être archivé plusieurs fois. Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée ou mise en miroir, et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données ne sont plus synchronisés (par exemple après une modification de la longueur du mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` s'exécutent également à nouveau à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée n'utilise généralement que des adresses IP privées. Utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance dispose d'une adresse IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveillez les quotas régionaux.** Un service actif en permanence (always-on) monopolise le quota de vCPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou le Logs Explorer :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres du Logs Explorer :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Monitoring** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU et de la mémoire. Le module crée des stratégies d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est vert sous Monitoring → Uptime checks, et consultez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus probables. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un `container_port` erroné ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans logs de conteneur :** lisez le titre de la page (Lab 5) — le 404 de l'application, le 404 de Google (`run.invoker` manquant ou chemin géré par le front-end tel que `/healthz`), ou le 404 d'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **200 mais rien n'est archivé :** les sondes et `/` ne voient que le serveur web ; le worker peut tomber en panne alors que les deux restent verts. Lisez les logs pour repérer les erreurs du worker et de Chromium (notes spécifiques à Linkwarden ci-dessous).
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` qui suit correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les logs de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **L'application a perdu son URL Redis :** définir `redis_auth` retire `REDIS_URL` (Lab 21) ; Linkwarden ne l'utilise pas.
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le front-end ; utilisez un chemin desservi par l'application, tel que `/` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec un test d'écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur l'IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant que quoi que ce soit ne soit modifié (Labs 5, 2, 10).
- **Échec du build d'image ou de la mise en miroir :** consultez l'historique de Cloud Build pour trouver le log du build échoué sous Cloud Build → History.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière activée, toute identité extérieure à `fence_administrators` est bloquée par conception.
- **`Quota exceeded` / 503 sans logs au démarrage à froid :** le quota de CPU Cloud Run régional est épuisé par les services permanents (always-on) ; réduisez les autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; inoffensif |
| Lab 6 | Le secret `linkwarden-lab-marker` que vous avez créé | `gcloud secrets delete linkwarden-lab-marker --project="$PROJECT"` |
| Lab 7 | Une copie des archives dans l'un de vos buckets | supprimez-le, ou conservez-le comme sauvegarde |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créé(e) par le module s'il était absent | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies dans le bucket partent avec le bucket) | supprimez-les localement |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | supprimez-le chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression (destroy) échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes propres à Linkwarden pour les tâches 3 à 6 {#linkwarden-specific-notes-for-tasks-36}

- **Mise à niveau de Linkwarden.** Avec la valeur par défaut `latest`, chaque nouveau build peut récupérer une nouvelle version. Éinglelez `application_version` à un tag de version (Lab 3) et déplacez-le délibérément ; l'image applique les migrations Prisma au premier démarrage de la nouvelle révision. Effectuez d'abord une sauvegarde de la base de données et une copie du bucket d'archives (Lab 7) : une migration ne peut pas être annulée par un retour arrière (rollback) de la révision.
- **`NEXTAUTH_SECRET` n'est pas destiné à la rotation.** Il signe les sessions ; une nouvelle valeur déconnecte tous les utilisateurs.
- **Les liens sont enregistrés mais jamais archivés.** Confirmez d'abord que le service est sain (Task 2). Lisez ensuite les logs du processus `worker` et des erreurs Chromium ou Playwright :
  `gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep -i -E "worker|chrom|playwright|archive"`.
  Une sortie pour dépassement de mémoire (out-of-memory) signifie que `memory_limit` est trop petit pour le lot (Lab 4, ou `archive_take_count` inférieur dans le Lab 6). Si Chromium ne peut pas démarrer du tout, `disable_browser = true` permet de faire fonctionner le reste de Linkwarden pendant que vous menez l'enquête (Lab 6). Vérifiez également que `min_instance_count` est toujours d'au moins 1 (Lab 4).
- **Archives manquantes après une nouvelle révision.** Le point de montage des archives a été remplacé — généralement par une entrée qui vous est propre sur `/data/data` dans `gcs_volumes` (Lab 11).
- **La connexion redirige vers le mauvais hôte.** `NEXTAUTH_URL` pointe vers un endroit inaccessible pour le navigateur — généralement après que le Lab 10 a fermé l'URL `run.app`. Définissez-le, avec le suffixe `/api/v1/auth`, dans `environment_variables` (Lab 6).
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données Linkwarden **et** efface `gcs-$SERVICE-storage` ainsi que toutes les archives qu'il contient (le bucket est créé avec `force_destroy`). Effectuez d'abord un export et copiez le bucket (Lab 7).

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Cartographie explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette table de correspondance (et non module_services, qui est une liste lisible par l'humain pour l'interface de confirmation de déploiement) afin de déterminer quels bascules create_* de Services_GCP doivent être activées lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés correspondent 1:1 aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le parcours de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est obtenue pour chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs pouvant afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources (par ex. « rad-module-creator@PROJECT_ID.iam.gserviceaccount.com »). |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel d'API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de **l'adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom lisible par l'humain pour l'interface de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle sidecar tel qu'un Redis dédié, un worker ou un proxy). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR au sein du pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). Le conteneur principal (d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume Cloud Run utilisé pour le montage NFS. À remplacer lorsqu'un déploiement nécessite un deuxième partage NFS avec un nom de volume distinct (par ex. 'nfs-data-volume', 'nfs-media-volume'). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | `"crappdb"` | Oui | Nom de la base de données à créer dans l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex. 'app_db'). REMARQUE : cette valeur ne donne PAS son nom à la base de données. Les deux socles dérivent le vrai nom de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex. 'app_user'). REMARQUE : cette valeur ne donne PAS son nom à l'utilisateur de base de données. Les deux socles dérivent le vrai utilisateur du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Oui | Permet l'installation d'extensions PostgreSQL répertoriées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés depuis la configuration du module d'application lorsqu'il est appelé depuis un wrapper. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Oui | Permet l'installation de plugins MySQL répertoriés dans mysql_plugins une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de MySQL. Utilisé uniquement pour la validation des entrées. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'interrompre l'opération. Délimite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez cette valeur au moins sur le temps d'attente de la tâche du job (max_retries + 1), plus une marge. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Linkwarden sous son propre compte de service au lieu de celui partagé du tenant |
| Lab 3 — Identité de l'application | Épingler `application_version` au lieu de `latest`, et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le processeur et la mémoire pour le serveur web, le worker d'archivage et Chromium sans interface graphique, maintenir le worker en cours d'exécution et répartir le trafic entre les révisions |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et ajouter la connexion Google en amont de Linkwarden |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et gérées par Secret Manager, voir les valeurs portant des noms d'identifiants migrées automatiquement vers Secret Manager, et optimiser le worker d'archivage |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et identifier le fichier réellement lu par une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer Linkwarden derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajouter un bucket et un second montage GCS Fuse sans perdre le montage d'archive, et prouver que les archives survivent à une nouvelle révision |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de Linkwarden, identifier les paramètres qui les nomment réellement et exécuter une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation enchaîné et un job planifié qui rapporte la taille du bucket d'archives |
| Lab 14 — Observabilité et santé | Lire les sondes HTTP de Linkwarden sur `/`, voir quelles variables de sonde sont actives, et créer un test de disponibilité et une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir quelles variables Redis le module injecterait et pourquoi Linkwarden n'en a pas besoin |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activer la journalisation d'audit détaillée, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
