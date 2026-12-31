---
title: "PocketBase sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez PocketBase sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/PocketBase_CloudRun.md @ ce7fdd13 sha256:09f573bbffff -->

# PocketBase sur Cloud Run — Guide de lab {#pocketbase-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/PocketBase_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 20 à 30 minutes, dont la majeure partie à attendre le build de l'image et le premier déploiement ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 6 à 7 heures.

PocketBase est un backend open-source regroupé dans un unique binaire Go : une base de données SQLite intégrée, une API REST et temps réel, une authentification intégrée, un stockage de fichiers et un tableau de bord d'administration accessible sur `/_/`. Le module **PocketBase sur Cloud Run** le déploie sous la forme d'un service Cloud Run v2 unique (gen2) à l'écoute sur le port 8090. Il n'a **pas de base de données Cloud SQL** (`database_type = "NONE"`) : PocketBase conserve tout son état — les fichiers de base de données SQLite, les fichiers importés et les paramètres — sous `/pb_data`, et le module y monte le bucket Cloud Storage `gcs-$SERVICE-storage` à l'aide de GCS Fuse. Une seule instance est maintenue en cours d'exécution (`min_instance_count = 1`) et le wrapper refuse au moment du plan (plan time) tout `max_instance_count` supérieur à 1, car la base de données intégrée ne prend en charge qu'un seul rédacteur (single writer). Il s'agit d'un wrapper léger : les éléments spécifiques à l'application (un petit Dockerfile build `FROM ghcr.io/muchobien/pocketbase`, épinglé à `0.22.21` lorsque `application_version` vaut `latest`, un script de démarrage qui crée le premier administrateur, le port, le point de montage `/pb_data` et les sondes `/api/health`) proviennent de la configuration de l'application PocketBase partagée ; il crée un secret (le mot de passe du premier administrateur), aucun job d'initialisation et aucun Redis. Tout le reste — réseau, identité, sécurité et surveillance — provient du module socle App_CloudRun.

> **À lire avant d'y placer de vraies données :** SQLite sur GCS Fuse est la combinaison de stockage contre laquelle les règles de ce dépôt mettent en garde : GCS Fuse ne fournit aucun verrouillage par plage d'octets (byte-range) ni par mémoire partagée, dont SQLite a besoin, et Cloud Run exécute brièvement l'ancienne et la nouvelle révision côte à côte lors de chaque déploiement (rollout). La variante GKE du module indique la même chose dans sa description (« SQLite sur GCS FUSE n'est pas fiable pour le verrouillage ») et utilise un disque de blocs à la place. Le lab 11 explique ce que cela implique en pratique et ce qui a été mesuré ou non. Traitez ce déploiement Cloud Run comme un lab ou un backend sans enjeu critique, et sauvegardez `/pb_data` avant chaque modification (lab 7).

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les collections, les règles et les fonctionnalités d'API de PocketBase. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une référence (baseline), puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 et 2).** Déployez une référence avec les valeurs par défaut et vérifiez-la, notamment en vous connectant en tant qu'administrateur PocketBase et en retrouvant les fichiers de base de données dans le bucket de stockage. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (lab 4 = groupe 4). Après la référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration -> apply -> vérification -> exploration -> retour arrière. Trois groupes (7, 9 et 12) concernent principalement une base de données SQL que cette application ne possède pas ; ces labs montrent ce que font les gardes-fous à la place.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer PocketBase avec les valeurs par défaut, vous connecter en tant qu'administrateur et retrouver chaque ressource créée | 20 à 30 min | Référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter PocketBase sous son propre compte de service au lieu de celui partagé par le tenant | 20 à 25 min | Non | Barrière uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et retracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, observer le plan refuser une seconde instance et comprendre ce que signifie la mise à l'échelle à zéro (scale-to-zero) pour PocketBase | 20 à 30 min | Non | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google en amont de PocketBase | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer une variable nommée d'après des identifiants être automatiquement déplacée vers Secret Manager, et attribuer des libellés et annotations au service | 20 à 30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Découvrir ce que copie la sauvegarde planifiée lorsqu'il n'y a pas de base de données Cloud SQL, apprendre ce que fait ici une importation de sauvegarde, et sauvegarder vous-même `/pb_data` | 15 à 20 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub -> Cloud Build -> Cloud Deploy | 20 min (BinAuthz) / 40 min ou plus (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Observer le plan refuser du SQL personnalisé sur une application sans base de données, et comprendre ce que feraient les paramètres de découverte NFS de ce groupe | 10 à 15 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN en amont de PocketBase, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un second montage GCS Fuse sans perdre le montage `/pb_data`, et comprendre le risque lié à SQLite sur GCS Fuse | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer depuis le service en cours d'exécution que PocketBase n'a pas de base de données Cloud SQL, et identifier quels paramètres de ce groupe n'ont aucun effet | 10 à 15 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation et un job planifié qui rapporte la taille de `/pb_data` depuis le bucket de stockage | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes `/api/health` de PocketBase, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer PocketBase depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée par le module — y compris le bucket qui contient toute la base de données.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket ou la politique déployés.
- Expliquer pourquoi cette application exécute exactement un réplica (instance) et pourquoi son stockage est le point faible sur Cloud Run.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris tout ce qui concerne les labs de fonctionnalités — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple
`pocketbasedemo1a2b3c4d`) et les ressources associées à l'application d'après lui : le bucket de stockage est
`gcs-$SERVICE-storage`. La Tâche 1 définit `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les entrées indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms des variables.
- **Modifications sécurisées ou non.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. Modifier un champ **non marqué** déclenche un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et formateur.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis **Revert** avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply vert prouve seulement que Terraform a terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'end-point. Des tests de groupe sur le socle (foundation) appelé par ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **PocketBase (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec des logs en temps réel.

2. La plateforme construit l'image avec Cloud Build (un wrapper léger,
   `FROM ghcr.io/muchobien/pocketbase:<POCKETBASE_VERSION>`), crée le bucket `storage` et le
   secret contenant le premier mot de passe administrateur, puis démarre le service avec ce bucket monté à l'emplacement
   `/pb_data`. Il n'y a pas de base de données ni de job d'initialisation — PocketBase crée son schéma SQLite
   lui-même au premier démarrage —, de sorte qu'un premier déploiement consiste principalement en la construction de l'image : comptez environ **10 à 20 minutes**,
   voire plus si `Services_GCP` doit être provisionné au préalable.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom, afin que les commandes continuent de
   fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~pocketbase" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

La ligne de base avec les valeurs par défaut : 1 vCPU / 1 Gio, **un réplica toujours en cours d'exécution et jamais plus d'un** (`min_instance_count = max_instance_count = 1`), facturation du processeur basée sur les requêtes (ce wrapper
ne déclare pas `cpu_always_allocated`, c'est donc la valeur par défaut `false` du socle qui s'applique), gen2,
trafic public entrant (`ingress_settings = "all"`), pas de NFS, pas de Redis, pas de Cloud SQL, et le bucket
`gcs-$SERVICE-storage` monté sur `/pb_data`. Le service est public par conception — l'API REST
de PocketBase est destinée à être appelée par vos applications clientes — et le tableau de bord administrateur à l'adresse `/_/` n'est protégé que
par le compte administrateur avec lequel vous vous connectez à la Tâche 2.

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms (namespace) distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex. prod, dev, t1) — la limite est imposée par la limite de 30 caractères des ID de compte de service de GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"     # expect 200
   curl -s "$SERVICE_URL/api/health"                                       # a small JSON body with "code":200
   ```

   `/api/health` est le chemin appelé à la fois par le démarrage et par la sonde de vivacité (liveness) ; il est public et ne nécessite pas de connexion. L'enregistrement de test correspond à une configuration par défaut réussie (PASS) (le service a été déployé et a servi du trafic) ; il n'indique pas de corps de réponse, considérez donc le corps ci-dessus comme un exemple de ce qu'il faut rechercher, et non comme une sortie enregistrée.

2. **Connectez-vous en tant qu'administrateur.** Au démarrage, avant que le site ne soit public, le conteneur crée
   l'administrateur `admin@example.com` avec un mot de passe généré. Les **Sorties** (**Outputs**) du déploiement
   indiquent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL/_/` dans un navigateur et connectez-vous avec ce mot de passe. Vous pourrez ensuite modifier
   l'adresse e-mail et le mot de passe dans le tableau de bord. Créez ensuite une petite collection (par exemple
   `notes` avec un champ texte) et ajoutez un enregistrement ; le lab 11 l'utilise.

   > Si vous définissez `application_version` sur une version 0.23 ou ultérieure, le parcours de première exécution est différent
   > (les versions plus récentes de PocketBase affichent à la place un lien d'installation unique dans les logs du conteneur, et
   > le mot de passe généré n'est pas utilisé). Ce guide décrit uniquement la valeur par défaut épinglée.

3. **Recherchez la base de données dans le bucket.** `/pb_data` est le bucket monté, les fichiers écrits
   par PocketBase sont donc visibles depuis l'extérieur du conteneur :

   ```bash
   gcloud storage ls "gs://gcs-$SERVICE-storage/"
   # expect PocketBase's SQLite files (data.db and logs.db, possibly with -wal/-shm companions)
   # and a storage/ prefix once a record has an uploaded file
   ```

   La liste exacte des fichiers n'a pas été enregistrée pour ce module ; comparez-la avec ce que vous voyez après
   le redémarrage du lab 11.

4. Vérifiez ce que le module a communiqué au conteneur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print({e['name']: e.get('value') for e in c.get('env', []) if e['name'] in ('APP_NAME','APP_VERSION','CLOUDRUN_SERVICE_URL','DB_HOST','DB_PORT')}); \
   print('port', c['ports'][0]['containerPort']); print([m['mountPath'] for m in c.get('volumeMounts', [])]); \
   print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   ```

   Attendu : le port `8090` ; un montage de volume sur `/pb_data` ; `minScale` et `maxScale` définis tous deux sur `1` ;
   `cpu-throttling` `true` ; `CLOUDRUN_SERVICE_URL` défini sur la forme avec numéro de projet de l'URL
   du service. Vous verrez également `DB_HOST` vide et `DB_PORT` `0` : le socle injecte ses variables `DB_*`
   même lorsqu'il n'y a pas de base de données (vérifié sur Homepage_CloudRun (exécution représentative du 2026-11-18)).
   PocketBase ne les lit pas.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> PocketBase sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service
dédié · découvrir comment fonctionne la barrière de refus IAM optionnelle et pourquoi elle nécessite un accès au niveau de l'organisation.
**Temps :** 20–25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite
`roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être
accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant> du locataire. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Modifier un déploiement en cours d'exécution peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (IAM deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du locataire perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources isolées de cette application lorsque fence_enabled est activé : la personne qui la déploie et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "monitoring" } # lowercase keys/values
dedicated_service_account_id = "pocketbase-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux
de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une
**nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: pocketbase-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~pocketbase-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# PocketBase still works under the new identity (the /pb_data bucket is reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"   # expect 200
gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-storage" --format=json | grep -c "pocketbase-lab-sa@"   # expect 1 or more
```

Vérifié sur App_CloudRun (le groupe 2 est du code de socle
que ce module appelle sans modification ; `dedicated_service_account_id` est postérieur au socle de ce module
et n'a pas été exécuté sur PocketBase). La seule vérification spécifique à l'application est la dernière ligne : la nouvelle identité
doit pouvoir lire et écrire dans le bucket `/pb_data`. Ouvrez également `$SERVICE_URL/_/` et connectez-vous —
la collection que vous avez créée dans la tâche 2 doit toujours s'y trouver.

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du locataire : listez les rôles de `cloudrun-sa-*` de la même manière. Le
  compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du locataire ; le compte dédié
  est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Le seul secret propre à l'application est le premier mot de passe administrateur, l'autre attribution spécifique à l'application
  à examiner est donc celle sur le bucket `/pb_data` (la dernière commande ci-dessus).
- **Barrière (visite guidée en lecture seule si vous n'avez pas les rôles au niveau de l'organisation).** Avec `fence_enabled = true`,
  le plan vérifie d'abord les permissions de l'identité qui effectue le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est
  absent, il **échoue au moment de la planification (plan time)** avec un message indiquant la permission manquante, avant
  qu'aucun élément ne soit créé. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux
  ressources de l'application et une politique de refus qui bloque tout mandant (principal) à l'exception du compte dédié et
  de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte tous les jobs et le service ; effectuez
  cette opération pendant une période calme. Vider ce champ ramène PocketBase sur le compte partagé. Chaque modification
  crée une nouvelle révision, et chaque nouvelle révision est un moment où deux instances partagent brièvement les
  fichiers SQLite sur `/pb_data` (lab 11) — effectuez une sauvegarde au préalable (lab 7).
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ;
  le compte partagé du locataire ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision exécutée en tant que compte partagé ; le compte dédié
est supprimé par l'apply.

---


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre la montée de version jusqu'à l'obtention d'une nouvelle image et d'un nouveau réplica.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'un nouveau réplica · confirmer le nom qui ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"pocketbase"` | **Non** | Identifiant interne du service PocketBase. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre, 1 à 20 caractères alphanumériques minuscules ou tirets (par exemple, « pocketbase », « pocketbase-prod »). |
| `application_display_name` | `"PocketBase"` | Oui | Nom convivial affiché dans l'interface de la plateforme et la console Cloud Run (par exemple, « PocketBase »). |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement (par exemple, « Backend PocketBase pour votre application »). |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker PocketBase. Utilisez « latest » pour la version la épinglée à une version spécifique (par exemple, « latest », « v1.9.0 »). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "PocketBase (lab)"             # free text, safe to change any time
description              = "Lab: PocketBase backend"      # becomes the Cloud Run service description
application_version      = "0.22.21"                      # was "latest" — a new tag forces a new build + revision
```

`description` est la variable propre de ce module : la configuration partagée la transmet au socle en tant que description de l'application, qui est inscrite sur le service Cloud Run. Le paramètre `application_description` (Annexe) du socle n'est pas lu par ce wrapper. `application_version` atteint le Dockerfile en tant qu'argument de build `POCKETBASE_VERSION` (et non le propre paramètre `APP_VERSION` du socle, qui forcerait `latest`) ; `latest` est converti en la version épinglée `0.22.21` pour le build, de sorte que passer de `latest` à `0.22.21` compile la même version sous un tag honnête. L'image amont `ghcr.io/muchobien/pocketbase` est taguée avec des numéros de version bruts (`0.22.21`), de sorte que l'exemple `v1.9.0` dans la description de la variable n'est pas un tag qui y existe.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** (Update) avec le mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée un nouveau réplica ; les champs de nommeté mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/pocketbase:0.22.21 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 0.22.21

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

La collection et l'enregistrement que vous avez créés dans la tâche 2 se trouvent toujours dans le tableau de bord à l'adresse `$SERVICE_URL/_/` — la base de données réside dans le bucket, pas dans le réplica. Vérifié sur App_CloudRun (montée de version → nouveau build et nouveau réplica) ; non réexécuté sur PocketBase.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et réappliquez : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute d'après le tag. Lisez plutôt le **digest** de l'image à partir du réplica (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni réplica n'est créé — un nouveau build nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement** — le formulaire affiche un avertissement, car aucun des deux n'est update-safe. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service et un bucket de stockage flambant neufs et détruit les anciens — or l'ancien bucket contient l'intégralité de votre base de données PocketBase.
- **Une montée de version est une mise à niveau de la base de données.** PocketBase migre les fichiers SQLite situés dans `/pb_data` lors du premier démarrage d'une version plus récente. Copiez d'abord le bucket (Lab 7) ; il est impossible de revenir à l'ancien tag avec des données mises à niveau. Les versions 0.23 et ultérieures modifient également le modèle d'administrateur et le flux de premier démarrage, testez donc un saut par-delà cette limite sur une copie, et non sur vos données de production.
- `application_name` plus `tenant_id` doivent respecter la limite de 63 caractères pour les noms — un contrôle au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "PocketBase"` et la valeur par défaut `description`. Laisser `application_version = "0.22.21"` est sans danger (c'est la même version `latest` que les builds) ; le réinitialiser à `latest` déclenche un autre build.


---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner PocketBase, comprendre pourquoi il s'exécute sur une seule instance exactement, et appréhender ce que signifient le scale-to-zero et la répartition du trafic pour une application dont la base de données est un fichier.

**Vous allez :** augmenter le CPU et la mémoire et relire le réplica · soumettre `max_instance_count = 2` et lire l'erreur du plan · observer ce que change `min_instance_count = 0`.
**Temps :** 20 à 30 min · **Coût :** aucun au-delà de l'unique instance que la valeur par défaut maintient déjà en service ·
**Prerequisites :** Tâche 2 effectuée (un compte administrateur et une collection existent).

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer PocketBase. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, « 1000m », « 2000m »). |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. PocketBase est un binaire Go unique et léger ; 512Mi conviennent confortablement à la plupart des charges de travail (par exemple, « 1Gi », « 4Gi »). |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité. Définissez sur 1 ou plus pour éviter les démarrages à froid (cold starts) lors du chargement des index PocketBase (par exemple, 1). |
| `cpu_always_allocated` | `false` | Oui | Conserver le CPU entre les requêtes (facturation basée sur l'instance). Nécessaire pour les tâches effectuées par l'application sans requête entrante : planificateurs, workers de files d'attente, tâches temporisées. Valeur par défaut `false` : CPU uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Pour une instance PocketBase unique, maintenez cette valeur à 1 pour la cohérence des données (par exemple, 1). Au plus un conteneur s'exécute, même avec une valeur plus élevée. |
| `container_port` | `8090` | Oui | Port TCP sur lequel écoute le conteneur PocketBase. Cloud Run achemine le trafic HTTP entrant vers ce port. Par défaut : 8090 (API HTTP PocketBase + interface d'administration) (par exemple, 8090). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant le renvoi d'une erreur 504 (timeout). Plage valide : 0 à 3600 (par exemple, 300). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run (par exemple, &#123; "run.googleapis.com/ingress" = "internal" }). |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource de service Cloud Run (par exemple, &#123; category = "production", tier = "database" }). |
| `enable_image_mirroring` | `true` | Oui | Met en miroir (mirror) l'image du conteneur PocketBase dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez « http1 » pour le protocole HTTP/1.1 standard, ou « h2c » pour HTTP/2 en clair (requis pour gRPC avec PocketBase) (par exemple, « http1 » ou « h2c »). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — PocketBase n'utilise pas de base de données Cloud SQL. |

`cpu_limit` et `memory_limit` sont les variables propres de ce module : la configuration partagée les convertit en limites de ressources du conteneur (le paramètre `container_resources` du socle figurant dans l'Annexe n'est pas lu par ce wrapper). `min_instance_count` et `max_instance_count` transitent également par la configuration partagée. **`cpu_always_allocated` n'est pas déclaré par ce wrapper**, il n'apparaît donc pas sur le formulaire et la valeur par défaut du socle (`false`, CPU basé sur les requêtes) s'applique toujours ; PocketBase n'exécute aucune tâche planifiée en interne que la valeur par défaut pénaliserait, à moins d'ajouter vos propres hooks de cron. Trois descriptions ci-dessus sont des textes hérités qui ne décrivent pas cette application : PocketBase n'a pas d'interface gRPC (conservez `container_protocol = "http1"`), son image provient de `ghcr.io` et non de Docker Hub, et le « chargement des index » mentionné dans la description de `min_instance_count` n'a pas été mesuré par ce module — un démarrage à froid (cold start) correspond ici à l'ouverture par le binaire de ses fichiers SQLite via GCS Fuse.

#### Étape 1 — Configurer {#step-1--configure-2}

Soumettez d'abord une deuxième instance seule, et lisez l'erreur du plan :

```hcl
max_instance_count = 2     # refused: PocketBase has a single embedded SQLite writer
```

Appliquez ensuite la modification de dimensionnement :

```hcl
cpu_limit            = "2000m"   # 2 vCPU
memory_limit         = "2Gi"
min_instance_count   = 1         # the default
max_instance_count   = 1         # the default, and the only value the wrapper accepts above 0
service_labels       = { tier = "backend" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

La première mise à jour échoue au stade du **plan** avec `max_instance_count (2) must be 1: PocketBase uses a single
embedded SQLite database and cannot run multiple concurrent writers against the same /pb_data path.` (une condition préalable dans le paramètre `validation.tf` de ce module) ; rien ne change. La seconde crée une mise à jour sur place du service et **un nouveau réplica**. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"       # 200 on the new revision
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'true'` (basé sur les requêtes — ce module ne peut pas le modifier), ainsi que votre libellé et votre annotation. Le dimensionnement et les libellés sont vérifiés sur App_CloudRun ; la condition préalable `max_instance_count` relève du code de ce module et n'a pas été sollicitée par sa configuration de base.

#### Pour aller plus loin {#explore-further-2}

- **Réduction à zéro (Scale to zero).** Définissez `min_instance_count = 0`, appliquez, laissez le service inactif pendant 30 minutes, puis chronométrez une requête : `time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"`. La première requête subit un démarrage à froid (le binaire ouvre ses fichiers SQLite via GCS Fuse). Rien n'est perdu — les fichiers se trouvent dans le bucket —, mais les abonnements en temps réel (realtime) sont interrompus lorsque l'instance est recyclée, et le test de disponibilité du Lab 14 est supprimé. La durée exacte du démarrage à froid sur ce module n'a jamais été mesurée. Rétablissez `min_instance_count = 1` par la suite.
- **Répartition du trafic** (à lire, ne pas exécuter sur des données importantes). `traffic_split` maintient deux réplicas actifs simultanément, ce qui signifie que deux instances ouvrent les mêmes fichiers SQLite sur le même bucket. Le contrôle d'instance unique du wrapper ne vérifie que `max_instance_count`, le plan accepte donc une répartition ; rien ne protège la base de données d'un second processus d'écriture.
- Essayez `min_instance_count = 1` avec `max_instance_count = 0` pour observer le contrôle `min_instance_count must not exceed max_instance_count` du wrapper.

#### Points de vigilance {#watch-out-for-2}

- **Conservez une seule instance.** Le plan impose `max_instance_count <= 1` ; ne contournez pas cette règle avec `traffic_split`.
- `container_port` doit rester à 8090 — l'image dessert `--http=0.0.0.0:8090` et les sondes l'interrogent.
- `memory_limit` inférieur à 512Mi est rejeté par Cloud Run gen2.
- `execution_environment` doit rester `gen2` : le montage GCS Fuse à l'emplacement `/pb_data` en a besoin.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "1Gi"
min_instance_count   = 1
max_instance_count   = 1
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

La restauration crée un réplica supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler les réseaux pouvant atteindre l'URL `run.app` de PocketBase et exiger une connexion Google avant qu'un utilisateur n'accède à l'API ou au tableau de bord `/_/`.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'internal' pour un accès réservé au cluster (recommandé pour les charges de travail de base de données), 'all' pour un accès internet public, ou 'internal-and-cloud-load-balancing' en présence d'un équilibreur de charge (Load Balancer). PocketBase étant une application web destinée aux utilisateurs (interface d'administration sur /_/ et API REST publique), sa valeur par défaut est 'all'. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle le trafic sortant routé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918 ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP (ex. : ['group:engineering@example.com']). |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise sur place (in-place), environ 2 minutes. Aucun changement de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/health` renvoie 200. Vérifié sur App_CloudRun (l'ingress, l'egress et IAP font partie du code du socle) ; non réexécuté sur PocketBase. Tant que l'ingress est `internal`, chaque application cliente appelant l'API REST de PocketBase depuis Internet est également bloquée — PocketBase ne dispose pas d'écouteurs publics et d'administration séparés.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède au tableau de bord.
  IAP bloque également tous les clients non-navigateurs de l'API REST qui ne peuvent pas présenter d'identité Google ;
  utilisez-le donc lorsque PocketBase dessert des personnes que vous pouvez lister, et non une application web ou mobile publique.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans aucun utilisateur ou dans un projet sans écran de
  consentement. Le plan échoue avant toute modification. C'est voulu : l'activation d'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait l'application
  inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de PocketBase (e-mails SMTP, appels aux fournisseurs OAuth2,
  S3 si configuré dans le tableau de bord) via le VPC et Cloud NAT. Vérifiez que
  le service renvoie toujours 200 par la suite.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission d'invoqueur manquante ; un petit corps JSON PocketBase
  avec `"code":404` = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec l'élément `enable_cdn` du lab 10.
- Avec `ingress_settings = "all"` et sans IAP, le service accorde `allUsers` le rôle d'invoqueur, de sorte
  que quiconque trouve l'URL accède à la page de connexion du tableau de bord. Les règles de l'API des collections
  de PocketBase déterminent qui peut lire ou écrire des données ; l'ingress seul n'identifie pas les utilisateurs.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison d'invoqueur public.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre correctement la configuration et les identifiants au conteneur, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · voir une variable en clair nommée comme un identifiant être convertie en secret · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run (ex. : &#123; TZ = "UTC" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet la fin de la réplication globale de Secret Manager. Plage valide : 0 à 300 (ex. : 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (ex. : '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui respecte les règles d'organisation limitant les emplacements) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant, le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name)" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le paramètre `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont volontairement laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` entraîne l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification ; rien ne fait pivoter automatiquement une valeur. Cette application n'a pas de mot de passe de base de données, donc `enable_auto_password_rotation` (Lab 12) ne s'applique pas.
- Vérifié sur App_CloudRun ; non réexécuté sur PocketBase. Hormis le premier mot de passe administrateur, le module ne transmet aucune configuration à PocketBase via l'environnement : les paramètres SMTP, S3 et OAuth2 sont saisis dans le tableau de bord `/_/` et stockés dans la base de données SQLite. Les éléments `LOG_LEVEL` et `LAB_PASSWORD` ci-dessus illustrent uniquement la gestion du module ; PocketBase ne les utilise pas.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis effectuez un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre le rôle de ce groupe pour une application sans base de données Cloud SQL, savoir ce que fait un import de sauvegarde dans ce contexte et sauvegarder les `/pb_data` de PocketBase de la seule manière qui fonctionne.

**Vous allez :** trouver le job de sauvegarde de fichiers et son planificateur (scheduler) · comprendre ce que fait un import de sauvegarde ici · copier le bucket `/pb_data` vers une sauvegarde datée et savoir comment restaurer à partir de celle-ci.
**Durée :** 15 à 20 min · **Coût :** faible (une copie du bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver (ex. : '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de rétention des fichiers de sauvegarde dans le bucket de sauvegarde GCS (ex. : 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de sauvegarde lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive (ex. : 'gcs'). |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde (ex. : 'tar'). |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

Ce que cela fait ici, d'après le code :

- Le job `db-export` du socle sauvegarde une **base de données Cloud SQL** ; or, avec `database_type =
  "NONE"` (figé par la configuration partagée), il n'y en a pas. Comme ce site possède son propre bucket, le socle crée à la place le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le démarre à `backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-storage` dans `files/storage/` du bucket `gcs-$SERVICE-backups`, tels quels : les fichiers SQLite dans un bucket ne sont pas vérifiés. Un site sans dossier sur le disque partagé n'obtient aucune archive `backups/backup-<time>.tar.gz`, uniquement cette copie. `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site ne comportant que des buckets n'en a aucune ; la copie en cours d'exécution dans `files/` n'est jamais purgée.
- `enable_backup_import = true` n'est plus refusé au moment du plan. La mise à jour crée le job `$SERVICE-files-import` et l'exécute. Sur un site ne comportant que des buckets, ce job ne nécessite aucune archive : il recopie chaque bucket depuis `files/<bucket>/` du bucket de sauvegardes vers un nouveau site dont les buckets ne contiennent aucun fichier, de sorte que `backup_file` et `backup_format` peuvent rester tels quels (`backup_source` doit être `"gcs"`). (L'ancien `backup_uri` est masqué dans l'Annexe et n'a aucun effet.)

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à configurer. Ne soumettez pas d'import sur ce site en cours d'exécution :

```hcl
enable_backup_import = false          # leave it off
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Rien à appliquer. Avant l'existence de la sauvegarde de fichiers, le plan refusait un import (`enable_backup_import
= true requires database_type to be set to a valid database engine (not "NONE")`). Désormais, la mise à jour créerait le job `$SERVICE-files-import` et l'exécuterait. Le bucket de ce site en cours d'exécution contient des fichiers, le job s'arrête donc avec le message *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has been changed."* et la mise à jour échoue.
Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` du bucket de sauvegardes de l'ancien site dans le nouveau (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec `deploy_application = true` et `enable_backup_import = true` ; consultez la section *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md).
*Lu dans le code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur PocketBase.*

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# The files backup job and its scheduler
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (and no …-db-export job)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Sauvegardez à présent ce qui compte — le bucket `/pb_data` :

```bash
STAMP=$(date -u +%Y%m%d-%H%M)
gcloud storage buckets create "gs://$SERVICE-backup-$STAMP" --project="$PROJECT" --location="$REGION"
gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://$SERVICE-backup-$STAMP/"
gcloud storage ls "gs://$SERVICE-backup-$STAMP/"          # the SQLite files and the storage/ prefix
```

La protection du plan qui refusait un import s'appliquait avant l'existence de la sauvegarde de fichiers ; la configuration "sans base de données" est vérifiée sur App_CloudRun. Le job de sauvegarde de fichiers et son planificateur sont *du code uniquement* pour ce module — lisez les deux commandes de liste ci-dessus plutôt que de vous fier à cette phrase.

**La copie par bucket d'une base de données SQLite active n'est pas garantie cohérente.** Cela vaut également pour la copie nocturne de `$SERVICE-files-export`. La copie ci-dessus lit `data.db` alors que PocketBase est susceptible d'être en train de l'écrire (ainsi que tout fichier `-wal` associé). Pour une sauvegarde sur laquelle vous pouvez compter, utilisez la fonctionnalité de sauvegarde propre à PocketBase : dans le tableau de bord à `$SERVICE_URL/_/`, ouvrez **Settings → Backups** et créez-en une. PocketBase écrit un fichier zip sous `/pb_data/backups`, qui correspond au même bucket ; la commande de copie ci-dessus capture alors une archive cohérente. Ce guide n'a exécuté ni l'un ni l'autre de ces chemins sur ce module.

#### Pour aller plus loin {#explore-further-5}

- Restaurez en recopiant les fichiers uniquement lorsqu'aucune écriture n'est en cours : définissez `min_instance_count = 0` (Lab 4), attendez que le nombre d'instances atteigne zéro, recopiez les fichiers dans `gs://gcs-$SERVICE-storage/`, puis définissez à nouveau `min_instance_count = 1`. Ou restaurez un fichier zip depuis **Settings → Backups** dans le tableau de bord, que PocketBase applique lui-même avant de redémarrer.
- Effectuez une sauvegarde avant chaque changement de version (Lab 3) et chaque modification créant une nouvelle révision.

#### Points de vigilance {#watch-out-for-5}

- Une restauration par copie de fichiers sous une instance en cours d'exécution peut être écrasée par la prochaine écriture de l'application, ou désynchroniser la base de données de son fichier WAL. Arrêtez d'abord les écriture, comme indiqué ci-dessus.
- La suppression du déploiement supprime `gcs-$SERVICE-storage` ainsi que tout son contenu (`force_destroy` est défini dans la configuration partagée). Votre bucket de sauvegarde vous appartient et n'est pas supprimé avec lui.

#### Rétablir {#revert-5}

```hcl
enable_backup_import = false
```

Supprimez le bucket de sauvegarde lorsque vous n'en avez plus besoin :
`gcloud storage rm -r "gs://$SERVICE-backup-$STAMP"`.

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire (Binary Authorization) pour le service, observer ses actions effectives, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses dépendances associées · observer une protection au moment du plan sur les bascules Cloud Deploy · *(external)* connecter un dépôt GitHub et lancer un build sur un push · *(external)* promouvoir une version de dev vers staging puis prod.
**Durée :** 20 min (autorisation binaire) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (ex. : 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline managé Google Cloud Deploy. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique s'applique à l'ensemble du projet et se paramètre dans Services_GCP (binauthz_evaluation_mode). |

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

**Mise à jour**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à trouver un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Protections (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(external)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; ce paramètre se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service et son propre stockage. Pour cette application, cela signifie que chaque étape dispose de **son propre bucket `/pb_data`** — sa propre base de données SQLite, son compte administrateur et ses collections — de sorte que les données créées dans `dev` n'apparaissent pas dans `prod`.
- Vérifié sur App_CloudRun (relecture de l'autorisation binaire et protections Cloud Deploy au moment du plan) ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et relèvent du *code uniquement* pour ce module.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont retirés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** voir le plan refuser du SQL personnalisé sur une app sans base de données, et comprendre les
> deux paramètres de découverte NFS qui partagent ce groupe.

**Vous allez :** soumettre une configuration SQL personnalisé et lire l'erreur du plan · lire ce que les paramètres de découverte NFS sélectionneraient si vous activiez le NFS.
**Temps :** 10–15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS. Ne s'applique pas à PocketBase (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL. Ne s'applique pas à PocketBase. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin pour les scripts SQL dans GCS. Ne s'applique pas à PocketBase. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL en tant qu'utilisateur root. Ne s'applique pas à PocketBase. |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). (ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`nfs_instance_name` et `nfs_instance_base_name` sont transmis au socle mais n'ont d'importance
que lorsque `enable_nfs = true` (Lab 11), que ce module laisse désactivé : PocketBase conserve tout dans
`/pb_data`, qui est le bucket de stockage, et non le NFS. Avec le NFS activé, un `nfs_instance_name` vide
auto-découvre le serveur NFS partagé que `Services_GCP` fournit ; un nom épingle une VM spécifique ; et
`nfs_instance_base_name` nomme la VM que le socle crée lui-même uniquement dans un
déploiement autonome sans `Services_GCP`.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-storage"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. La mise à jour échoue au stade du **plan** avec `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# expect nothing: no custom-SQL job was created
```

La protection est du code du socle (`App_CloudRun/validation.tf`) ; le job de SQL personnalisé en lui-même est
vérifié sur Odoo_CloudRun, qui dispose d'une base de données pour l'exécuter.

#### Pour aller plus loin {#explore-further-7}

- Lire le résultat de découverte NFS du socle sans activer le NFS pour cette app : lister les VM NFS
  que `Services_GCP` exécute avec `gcloud compute instances list --project="$PROJECT" --filter="name~nfs"`.
  C'est le serveur qu'un `nfs_instance_name` vide sélectionnerait.

#### Points de vigilance {#watch-out-for-7}

- N'activez pas `enable_nfs` pour cette app afin de « la rendre persistante » : `/pb_data` est déjà le
  bucket, et un partage NFS au `/mnt/nfs` par défaut est un chemin sur lequel PocketBase n'écrit jamais. Le
  wrapper Cloud Run monte toujours le bucket sur `/pb_data` (il n'expose pas le commutateur `enable_gcs_storage_volume` de
  la configuration partagée), donc pointer `nfs_mount_path` vers `/pb_data`
  mettrait deux volumes sur un même chemin plutôt que de déplacer la base de données. Nos règles de stockage listent également SQLite
  parmi les stores dont les systèmes de fichiers réseau de verrouillage ne fournissent pas de garantie fiable, de sorte que le NFS ne serait pas une
  correction approuvée même s'il pouvait y être monté.


#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer PocketBase derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder
à PocketBase sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont
bloquées · activer le CDN · pointer les propres liens de PocketBase vers le nouveau nom d'hôte.
**Temps :** 30–45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert
globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :**
aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste de noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est à true. (ex. ['pocketbase.example.com']) |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Réglez sur 0 pour désactiver. (ex. 7) |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. (ex. true)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement avec socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 selon Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Réglez sur 0 pour désactiver. (ex. 30)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement avec socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 selon Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15–17 nouvelles ressources (politique de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de transfert) et à un changement de trafic entrant sur le service. L'apply prend
5–10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre
15–60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# PocketBase through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health"                            # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage administrative, des règles préconfigurées SQLi/XSS/LFI/RCE et un bannissement basé sur le taux, et les deux
URL de sonde renvoient **403**. Vérifié sur App_CloudRun (l'équilibreur de charge, les règles WAF, le basculement du trafic entrant et la protection CDN sont du code du socle) ; non réexécuté sur PocketBase.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `pb.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["pb.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN sur un asset statique du tableau de bord admin : trouvez-en un dans le code source
  de la page (`curl -s "https://$LB_HOST/_/" | grep -o 'src="[^"]*"' | head`), puis répétez
  `curl -sI "https://$LB_HOST/<that-path>" | grep -i -E "age|cache"` quelques fois. Les réponses de l'API sont
  spécifiques à chaque utilisateur et ne doivent pas être mises en cache ; vérifiez que les réponses `/api/...` ne reviennent pas avec un en-tête `age`.
- **Les propres liens de PocketBase.** PocketBase génère les liens dans ses e-mails (vérification, réinitialisation
  de mot de passe) à partir de l'**Application URL** stockée dans ses paramètres, et non à partir d'une variable d'environnement.
  Une fois que l'équilibreur de charge est actif, ouvrez `https://$LB_HOST/_/`, allez dans **Settings → Application**
  et définissez l'Application URL sur `https://<LB_HOST>`. Le module y stocke l'adresse `run.app` du service ;
  celle que vous saisissez est conservée.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- Une fois que Cloud Armor est activé, utilisez le nom d'hôte de l'équilibreur de charge pour le tableau de bord **et dans la configuration du SDK PocketBase de chaque application cliente** ; l'URL `run.app` renvoie le 404 du trafic entrant.
- Les règles préconfigurées SQLi/XSS inspectent les chaînes de requête et les corps. La syntaxe des filtres de l'API de PocketBase
  (`?filter=...`) peut leur sembler être du SQL ; testez les requêtes réelles de votre application cliente avant de vous reposer
  sur le WAF placé devant elle. Cela n'a pas été mesuré sur ce module.

- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec l'IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la politique, le certificat et l'IP, et remet le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un second montage GCS Fuse sans perdre le montage `/pb_data`,
> prouver que vos données surviennent à une nouvelle révision et comprendre pourquoi SQLite sur GCS Fuse est le point
> faible de ce module.

**Vous allez :** ajouter un bucket et un montage à côté du montage `/pb_data` · relire les montages ·
effectuer une opération d'écriture-redémarrage-lecture sur un enregistrement PocketBase · lire le risque lié au stockage et décider du niveau de
confiance à accorder à ce déploiement.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés et des clés KMS ; elles n'ont pas été testées sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage PocketBase est créé automatiquement. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) monté dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté (par exemple, '/mnt/nfs'). |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes de système de fichiers via GCS Fuse. Le bucket de stockage PocketBase est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur vrai (true), crée un trousseau de clés CMEK KMS et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur vrai (true), active le chiffrement CMEK des images de conteneur dans Artifact Registry. |

Fonctionnement du stockage sur ce module, d'après la lecture du code :

- Le bucket `storage` (`gcs-$SERVICE-storage`) est toujours ajouté par la configuration partagée, et
  les entrées `storage_buckets` y sont **ajoutées**, associées par `name_suffix`.
- Vos entrées `gcs_volumes` sont ajoutées au propre montage `/pb_data` du module, associé par `name`. Seule
  une entrée nommée `storage` le remplace, n'utilisez donc pas ce nom : avec un autre chemin, PocketBase démarre
  une base de données totalement neuve et vide sur le disque temporaire du conteneur — avec un nouveau `admin@example.com`
  qui possède le mot de passe généré (Tâche 2).
- `enable_nfs` reste `false` : rien dans cette application n'écrit dans `nfs_mount_path` (Lab 9).

#### The storage risk: SQLite on GCS Fuse {#the-storage-risk-sqlite-on-gcs-fuse}

Tout l'état de PocketBase repose sur des fichiers SQLite situés sous `/pb_data`, et sur Cloud Run, ce chemin est un montage GCS Fuse
d'un bucket de stockage d'objets. Les règles de stockage de ce catalogue désignent SQLite comme un système pour lequel le stockage réseau s'avère inadapté : ce qui manque, ce sont les
**verrous sur plage d'octets et en mémoire partagée** sur lesquels SQLite compte, et non le stockage en soi. Deux faits rendent
cette préoccupation bien réelle ici plutôt que théorique :

- **Cloud Run superpose les révisions.** Lors de chaque déploiement (mise à jour de version, modification de variable d'environnement, nouveau
  compte de service, ou même l'astuce de redémarrage du Lab 11 ci-dessous), l'instance de la nouvelle révision démarre et ouvre
  la base de données alors que l'ancienne est encore en train de servir. La vérification `max_instance_count <= 1` du wrapper
  (Lab 4) limite les instances par révision, et non cette superposition.
- **Les verrous de SQLite ne traversent pas un montage GCS Fuse.** Deux instances sur deux machines voient chacune leur
  propre vue des fichiers ; aucune ne voit les verrous ni l'index WAL de l'autre.

La variante GKE de ce module stocke les mêmes données sur un disque bloc et en explique la raison dans la description de son propre paramètre (« SQLite over GCS FUSE is unreliable for locking ») ; la variante Cloud Run
ne propose aucune option de périphérique bloc. Ce qui n'a **pas** été établi pour ce module : aucune corruption n'a été
reproduite, le mode journal de PocketBase sur cette image n'a pas été vérifié, et la référence de base
(18-08-2026) a simplement montré qu'un déploiement par défaut servait du trafic. Considérez une écriture-redémarrage-lecture réussie
ci-dessous comme la preuve que les données persistent lors d'un redémarrage sans trafic, **et non** comme la preuve que des écritures concurrentes lors d'un déploiement sont sans danger. Évitez d'écrire pendant les déploiements, effectuez une sauvegarde avant chacun
d'eux (Lab 7), et utilisez la variante GKE pour les données que vous ne pouvez pas vous permettre de perdre.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },  # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "exports"
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-exports` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|bucketName|mountPath"
# expect gcs-$SERVICE-storage at /pb_data and gcs-$SERVICE-exports at /mnt/exports
```

**Écriture-redémarrage-lecture sur un enregistrement.** Dans le tableau de bord, ajoutez un second enregistrement à la collection
créée à la Tâche 2 et notez-le. Attendez une minute sans utiliser l'application, puis forcez une nouvelle révision et
relisez le bucket :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage ls -l "gs://gcs-$SERVICE-storage/"      # data.db's update time follows your write
```

Rechargez `$SERVICE_URL/_/` : vous devez toujours être connecté en tant que même administrateur (ou pouvoir vous
reconnecter), et les deux enregistrements doivent toujours figurer dans la collection. Cette opération d'écriture-redémarrage-lecture n'a **pas**
été exécutée sur ce module — sa référence de base correspond uniquement à un succès avec la configuration par défaut. La dérivation du nom du bucket est du code Foundation vérifié sur
Odoo_CloudRun. (La **mise à jour** suivante supprime à nouveau
la variable `LAB_RESTART` ; cela est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets à l'aide d'une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne nommez pas une entrée `gcs_volumes` par `storage`.** Cela remplacerait le montage `/pb_data` du module.
- `create_cloud_storage = false` supprime le bucket de stockage, et avec lui la base de données.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).
- **SQLite sur GCS Fuse ne dispose d'aucun mécanisme de verrouillage fiable** (voir ci-dessus). Une seule instance est garantie ; la superposition
  durant un déploiement ne l'est pas. N'exécutez pas la répartition du trafic du Lab 4 et effectuez une sauvegarde avant chaque modification.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-exports` et rétablit le propre montage `/pb_data` du module.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** confirmer à partir du service en cours d'exécution que PocketBase ne possède pas de base de données Cloud SQL, observer
> le plan refuser la rotation du mot de passe, et savoir quels paramètres de ce groupe n'ont aucun effet ici.

**Vous allez :** lire les variables de base de données et les montages de la révision · soumettre une rotation de mot de passe et
lire l'erreur du plan.
**Durée :** 10 à 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — PocketBase n'a pas de base de données SQL ; database_type est fixé à NONE par PocketBase_Common. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — PocketBase n'a pas de base de données SQL. Transmis à foundation pour des raisons de compatibilité (par exemple, 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS casse l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et que l'ancienne version est détruite, ce qui empêche tout retour arrière. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie la rotation automatisée du mot de passe de la base de données. Non applicable — PocketBase n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après une rotation du mot de passe de la base de données avant de redémarrer Cloud Run. Non applicable — PocketBase n'a pas de base de données SQL (par exemple, 90). |

Rien dans ce groupe n'est actif sur PocketBase. Le moteur est fixé à `NONE` par la configuration
partagée, ce qui correspond à ce que lit foundation ; `database_type` dans le formulaire alimente uniquement les
protections au moment du plan de foundation, et le wrapper force `enable_cloudsql_volume = false`. Par conséquent,
foundation ne crée aucune base de données Cloud SQL, aucun utilisateur, aucun secret de mot de passe, aucun proxy ni aucun job de base de données, et
`database_password_length` ainsi que les paramètres de rotation n'ont aucun effet. La base de données de PocketBase
est le fichier SQLite situé dans `/pb_data` (Lab 11).

Deux paramètres connexes de l'annexe se comportent différemment sur ce wrapper : les
alias `db_*_env_var_name` sont transmis (depuis le 15-09-2026) mais n'ont aucune base de données à laquelle associer un alias, et
`service_url_env_var_name` est déclaré mais **non transmis** par `main.tf`, de sorte que sa configuration n'injecte
rien.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation = true     # will be refused at plan
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le plan échoue avec `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0].get('env', []) if e['name'].startswith(('DB_','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])]); print('containers:', len(s['containers']))"
gcloud sql instances list --project="$PROJECT" --format="value(name)"   # nothing created for this app
```

Attendu : un seul conteneur (pas de proxy Cloud SQL), aucun socket Cloud SQL parmi les volumes (uniquement le
volume de bucket `/pb_data`), `DB_HOST` et `DB_IP` vides, `DB_PORT` `0`, et `DB_NAME`/`DB_USER`
définis sur des noms dérivés du service qui ne pointent vers rien. Le chemin `database_type = "NONE"` et ses
protections sont vérifiés sur App_CloudRun ; les valeurs
restantes `DB_*` sont vérifiées sur Homepage_CloudRun (exécution représentative du 18-11-2026). PocketBase ne
lit aucune variable `DB_*`.

#### Points de vigilance {#watch-out-for-10}

- **N'essayez pas de doter PocketBase d'une base de données Cloud SQL.** Il ne peut pas en utiliser : son moteur de stockage est
  le SQLite intégré. Modifier `database_type` dans le formulaire ne change pas le moteur que
  foundation provisionne (celui-ci provient de la configuration partagée) ; cela modifie uniquement les
  protections du plan qui se déclenchent.
- `database_password_length` et les paramètres de rotation ne modifient rien ici.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajoutez vos propres jobs Cloud Run ponctuels et périodiques aux côtés de PocketBase,
> dont un qui lit `/pb_data` depuis le bucket de stockage.

**Vous allez :** ajouter une paire enchaînée de jobs d'initialisation · ajouter un job nocturne qui signale la taille
de `/pb_data` via un point de montage GCS Fuse · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés lors du déploiement. PocketBase ne nécessite aucun job d'init par défaut ; ne fournissez des jobs que pour des tâches de chargement de données personnalisées ou de migration. |
| `cron_jobs` | `[]` | Oui | Tâches récurrentes planifiées déployées en tant que jobs Cloud Run. (par exemple, pour des instantanés de collections ou des tâches de maintenance). |

Contrairement aux modules adossés à une base de données, celui-ci ne fournit **aucun** job d'initialisation propre, il n'y
a donc rien à récapituler : tout ce que vous listez constitue l'ensemble complet. Un job peut monter le bucket de la base de données en
nommant son volume dans `mount_gcs_volumes` (`"storage"`), et celui-ci est alors monté au même
chemin `/pb_data` qu'utilise le service.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First job in the chain"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab-first ran'; date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi" },     # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab-second ran after lab-first'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "pbdata-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /pb_data && ls -l /pb_data | head -20"]
  mount_gcs_volumes = ["storage"], cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-pbdata-size` et le déclencheur
scheduler, et exécute la chaîne d'init dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-pbdata-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-pbdata-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-pbdata-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"     # the size of /pb_data and its file list
```

Attendu : les deux jobs d'init ont réussi, `lab-second` se terminant après `lab-first` ; le planificateur est
`ENABLED` avec votre cron ; l'exécution manuelle liste les fichiers SQLite de PocketBase. Le
chaînage de jobs et la planification par cron sont vérifiés sur Odoo_CloudRun ; le montage du volume GCS propre
du module dans un job relève du *code uniquement* sur ce module.

#### Pour aller plus loin {#explore-further-10}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.

#### Points de vigilance {#watch-out-for-11}

- Maintenez les jobs en **lecture seule** (**read-only**) par rapport à `/pb_data`, et n'ouvrez jamais `data.db` avec un client SQLite depuis un
  job. L'application en cours d'exécution est le seul auteur de la base de données (Lab 4), et les verrous de SQLite ne traversent pas le
  montage GCS Fuse (Lab 11), donc un job qui écrit corromprait la base au lieu d'attendre son tour.
- Les jobs d'init exécutent des conteneurs simples avec votre commande ; ils n'exécutent pas PocketBase. Pour scripter
  PocketBase lui-même (collections, administrateurs), appelez son API REST depuis un job au lieu de toucher aux fichiers.

- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajustez les sondes de PocketBase, obtenez un test de disponibilité qui vous envoie des alertes et ajoutez
> votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/api/health` · ajouter une
alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (la valeur par défaut ici) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. PocketBase expose /health une fois complètement prêt. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Utilise /health (l'endpoint de vivacité dédié de PocketBase). Ne le changez pas en /health — PocketBase se déclare non prêt lors du chargement de grandes collections, ce qui provoque des redémarrages intempestifs de conteneurs. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité. Utilise /health (l'endpoint de vivacité dédié de PocketBase). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service PocketBase. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4 default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`startup_probe` et `liveness_probe` sont les variables propres de ce module et constituent les sondes actives : la
configuration partagée les transmet au socle, qui construit les sondes de la révision à partir de celles-ci.
Toutes deux ont pour valeur par défaut **`/api/health`**, l'endpoint de santé public de PocketBase. Leurs descriptions dans le
formulaire indiquent `/health` — et celle de vivacité indique "Do not change to /health" tout en décrivant
`/health` comme l'endpoint qu'elle utilise ; ce texte est erroné, les valeurs par défaut sont correctes. Conservez
`/api/health`. `startup_probe_config` et `health_check_config` (également dans ce groupe) ne sont **pas
lues** par le chemin du socle de ce wrapper — les modifier ne change rien.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte,
et déploie une nouvelle révision pour la modification de sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité affiche `path: /api/health` et `periodSeconds: 60` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/api/health` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10
est appliqué) ; une politique `$SERVICE-request-volume`. Dans la Console, **Monitoring → Uptime checks**
montre le test réussi depuis plusieurs régions en quelques minutes. Le câblage des sondes, du test de disponibilité et des alertes
est vérifié sur App_CloudRun. La ligne de base du module (configuration par défaut, 2026-08-18) s'est déployée
avec ces sondes `/api/health` et a servi du trafic, ce qu'une sonde de démarrage défaillante aurait
empêché ; le test de disponibilité en lui-même n'a pas été exécuté sur ce module.

#### Pour aller plus loin {#explore-further-11}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est délibéré — un
  test ciblant un service à mise à l'échelle à zéro (scale-to-zero) signale soit qu'il est hors service pendant qu'il dort, soit le maintient
  actif et le facture silencieusement comme toujours allumé.
- Modifiez `startup_probe_config` ou `health_check_config` et constatez qu'aucun changement n'a lieu sur la révision —
  ce qui confirme quels champs sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, donc
  un test externe échouerait indéfiniment alors que le service est en bonne santé.
- Un `/api/health` sain prouve que le binaire répond, pas que `/pb_data` est le bucket monté.
  Si le montage a été perdu (Lab 11), PocketBase est "sain" sur une base de données vide. Vérifiez le montage
  (Lab 11, Étape 3) lorsque des données semblent manquées.
- Le test de disponibilité ici ne modifie pas le profil de coût, car le module maintient déjà une
  instance en cours d'exécution. Sur un module à `min_instance_count = 0`, un test fréquent le
  maintiendrait en veille de manière silencieuse.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"

  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---


---

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume dans Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien en externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai (true), les violations VPC-SC sont enregistrées dans les journaux mais pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-12}

- Listez le bucket `/pb_data` (`gcloud storage ls "gs://gcs-$SERVICE-storage/"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée. Notez que les lectures et écritures GCS Fuse effectuées par l'application en cours d'exécution sont consignées de la même manière ; sur un PocketBase très sollicité, ce groupe peut donc générer un volume de journaux important.
- Vérifié sur App_CloudRun (relecture de la configuration d'audit et signalement de VPC-SC comme ignoré dans un projet sans organisation).

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-13}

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

2. **Mettez à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle relève donc d'une modification de configuration et non d'une modification manuelle via `gcloud` (une modification manuelle serait annulée lors du apply suivant). Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant la version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Effectuez une sauvegarde avant des modifications risquées** — toute modification qui déploie une nouvelle révision (Lab 7). Utilisez les options **Settings → Backups** de PocketBase pour obtenir une archive cohérente, puis copiez le bucket. Il n'y a pas de base de données Cloud SQL ni de job d'export de base de données pour cette application ; la tâche nocturne `$SERVICE-files-export` copie le bucket tel quel.

6. **Attention aux quotas régionaux.** Ce service maintient une instance active 24h/24 et 7j/7 par défaut. `min_instance_count = 0` préserve les données (elles restent dans le bucket) au prix de démarrages à froid et de la perte des connexions temps réel (Lab 4) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en indiquant `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des stratégies d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Journaux d'application** — PocketBase conserve son propre journal des requêtes dans la base de données SQLite (`logs.db`), consultable dans le tableau de bord sous **Logs** ; c'est souvent plus utile que le journal du conteneur pour les erreurs d'API, car il enregistre le chemin de la requête, le statut et le contexte d'authentification.

4. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux pannes les plus probables. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler les erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont été résolus. Un mauvais paramètre `container_port` ou une sonde de vivacité (liveness) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — erreur 404 de l'application, erreur 404 de Google (absence de `run.invoker` ou chemin géré par le frontal comme `/healthz`), ou erreur 404 du trafic entrant (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Le service est sain, mais votre propre administrateur ne peut plus se connecter, ou les données ont disparu :** PocketBase s'exécute sur une base de données vide — presque toujours parce que `/pb_data` n'est plus le point de montage du bucket (voir l'élément suivant). Ne commencez pas à travailler dans la nouvelle base de données ; corrigez d'abord le montage, sous peine de voir vos nouvelles données atterrir sur le disque temporaire.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
  Le module ne fournit aucun job propre, à l'exception du job de sauvegarde `$SERVICE-files-export` (Lab 7), de sorte que tout autre job listé est un job que vous avez ajouté (Lab 13).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le frontal ; utilisez `/api/health` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** lisez les points de montage de la révision (Lab 11). Une entrée `gcs_volumes` personnelle nommée `storage` avec un autre chemin remplace le montage, et l'application démarre à vide sur le disque temporaire.
- **`database disk image is malformed` ou `database is locked` dans les journaux :** le risque lié à SQLite sur GCS-Fuse décrit dans le Lab 11. Arrêtez les écritures (`min_instance_count = 0`, attendez d'avoir zéro instance), restaurez la dernière bonne sauvegarde du Lab 7 et évitez de déployer de nouvelles révisions en cours d'écriture. Si le problème se reproduit, déplacez les données vers la variante GKE.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après le apply (Lab 10).
- **Échec du plan sur IAP, le périmètre, le SQL personnalisé ou la rotation des mots de passe :** lisez le message — ces barrières de sécurité se déclenchent avant toute modification (Labs 2, 5, 9, 12).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build défaillant sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si le périmètre est activé, toute identité extérieure à `fence_administrators` se voit refuser l'accès par conception.
- **`Quota exceeded` / 503 sans journaux au démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services continus ; réduisez la voilure des autres services avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (supprimer)) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cela supprime tout ce que le module a créé — le service Cloud Run,
les buckets GCS (y compris `gcs-$SERVICE-storage`, **l'intégralité de votre base de données PocketBase et vos fichiers importés**), les éventuels jobs Cloud Run
que vous avez ajoutés, ainsi que les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le registre)
sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Élément | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Le bucket de sauvegarde daté que vous avez créé | `gcloud storage rm -r "gs://$SERVICE-backup-<stamp>"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans incidence |
| Lab 10 | L'enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** (supprimer).

---

### Notes propres à PocketBase pour les tâches 3 à 6 {#pocketbase-specific-notes-for-tasks-36}

- **Mise à niveau de PocketBase.** Définissez `application_version` sur un tag exact de
  `ghcr.io/muchobien/pocketbase` (des numéros bruts tels que `0.22.21`) (Lab 3). L'image est reconstruite
  à partir de ce tag et PocketBase migre les fichiers SQLite dans `/pb_data` lors de son premier démarrage. Effectuez d'abord une
  sauvegarde (Lab 7) ; il n'existe pas de chemin de rétrogradation pour les données migrées, et la version 0.23 ainsi que les suivantes modifient
  le modèle d'administrateur et le flux de premier démarrage.
- **Un secret, pas de Cloud SQL.** Secret Manager ne contient que le premier mot de passe administrateur ; le
  seul état réside dans le bucket. Le compte administrateur, les règles de collection, ainsi que les paramètres SMTP et OAuth2
  sont autant de lignes dans cette base de données SQLite.
- **Le mot de passe généré ne permet pas de se connecter :** il s'agit du *premier* mot de passe. Le déploiement
  ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans
  PocketBase.
- **Mot de passe administrateur perdu ?** Il n'existe pas de réinitialisation côté plateforme. Le binaire PocketBase dispose d'une
  commande `admin` pour cela, mais ce module ne vous offre aucun shell à l'intérieur du conteneur Cloud Run. Sur Cloud Run, la solution
  pratique consiste donc à restaurer une sauvegarde dont vous connaissez le mot de passe. Cela n'a pas été
  pratiqué dans le cadre de ce module.
- **Un site déployé avant que le premier administrateur ne soit généré** conserve ses comptes. Vérifiez sa
  liste d'administrateurs pour y repérer des comptes que vous ne connaissez pas.
- **Avant de supprimer,** extrayez `/pb_data` si vous souhaitez conserver vos données :
  `gcloud storage cp -r "gs://gcs-$SERVICE-storage" ./pocketbase-pb_data`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Elles n'apparaissent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module (par ex. « PocketBase Cloud Run : Déployer le backend open source PocketBase sur Google Cloud Run. »). |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Mappage explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit ce mappage (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour déterminer les bascules create_* de Services_GCP qui doivent être activées lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est celle que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement (par ex. 50). |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement détruit toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque cette option est activée (true), le déploiement échoue au moment de la phase de plan (plan) avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-la sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `enable_cloudsql_volume` | `false` | Oui | Forcé à `false` par `main.tf` indépendamment de cette valeur : PocketBase n'utilise pas Cloud SQL, et le socle refuse un proxy lorsque `database_type` vaut `NONE`. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Binary Authorization est activé avec `enable_binary_authorization` (Lab 8). |
| `max_revisions_to_retain` | `7` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. |
| `db_host_env_var_name` | `""` | Oui | Transmis (depuis le 2026-09-15), mais en l'absence de base de données, la valeur d'alias est vide. PocketBase ne lit aucun de ces éléments. |
| `db_user_env_var_name` | `""` | Oui | Transmis ; fait référence par alias à un nom d'utilisateur dérivé du service qui ne pointe vers rien (pas de base de données). |
| `db_name_env_var_name` | `""` | Oui | Transmis ; fait référence par alias à un nom de base de données dérivé du service qui ne pointe vers rien (pas de base de données). |
| `db_port_env_var_name` | `""` | Oui | Transmis ; contiendrait `0` (pas de base de données). |
| `service_url_env_var_name` | `""` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. `CLOUDRUN_SERVICE_URL` est toujours injecté par le socle. |
| `additional_containers` | `[]` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. |
| `additional_services` | `[]` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. |
| `application_database_name` | `"crappdb"` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Il n'y a pas de base de données (Lab 12). |
| `application_database_user` | `"crappuser"` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Il n'y a pas de base de données (Lab 12). |
| `application_description` | voir `variables.tf` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. La description du service provient de `description` (Lab 3). |
| `container_build_config` | voir `variables.tf` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. La configuration partagée fournit le build : Cloud Build compile le Dockerfile en une seule ligne `FROM ghcr.io/muchobien/pocketbase:<POCKETBASE_VERSION>`. |
| `container_image` | `""` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. L'image provient de la configuration partagée. |
| `container_image_source` | `"custom"` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. La configuration partagée fixe la source de l'image à `custom` (un build Cloud Build du Dockerfile du wrapper en une seule ligne). Le fichier `config/deploy.tfvars` versionné du module définit `prebuilt`, ce qui n'a par conséquent aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Les limites du conteneur proviennent de `cpu_limit` et `memory_limit` (Lab 4). |
| `db_password_env_var_name` | `""` | Oui | Transmis ; il n'y a pas de secret de mot de passe de base de données sur ce module, il n'a donc rien à transporter. |
| `enable_mysql_plugins` | `false` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Pas de base de données. |
| `enable_postgres_extensions` | `false` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Pas de base de données. |
| `enable_redis` | `false` | Oui | **Inerte ici.** `main.tf` force `enable_redis = false` pour le socle : PocketBase n'utilise pas Redis. Depuis le 2026-09-21, la valeur par défaut est `false`, de sorte que la plateforme n'approvisionne plus la VM NFS/Redis partagée pour ce module. |
| `job_execution_wait_timeout` | `900` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. La valeur par défaut du socle s'applique. |
| `module_writable_secret_ids` | `{}` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. |
| `mysql_plugins` | `[]` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Pas de base de données. |
| `network_name` | `""` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Le socle découvre le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. NFS est désactivé par défaut (Lab 11). |
| `postgres_extensions` | `[]` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Pas de base de données. |
| `prereq_subnet_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. |
| `redis_auth` | `""` | Oui | **Non transmis par ce wrapper** Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux (logs), mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CÈSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Redis est désactivé (`enable_redis`). |
| `redis_port` | `"6379"` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Redis est désactivé (`enable_redis`). |
| `sql_instance_base_name` | `"app-sql"` | Oui | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Pas de base de données. |
| `sql_instance_name` | `""` | **Non** | **Non transmis par ce wrapper** (`main.tf` ne le transmet jamais), donc sa modification ne change rien. Pas de base de données. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter PocketBase avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision ainsi produites |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le processeur et la mémoire, voir le plan refuser une deuxième instance et comprendre ce que signifie la mise à l'échelle à zéro (scale-to-zero) pour PocketBase |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant PocketBase |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée d'après un secret vers Secret Manager, et attribuer des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Voir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données Cloud SQL, comprendre le rôle d'une importation de sauvegarde dans ce contexte et sauvegarder vous-même `/pb_data` |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique associée ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Voir le plan refuser du SQL personnalisé sur une application sans base de données, et comprendre à quoi servent les paramètres de découverte NFS de ce groupe |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer PocketBase derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajouter un bucket et un deuxième montage GCS Fuse sans perdre le montage `/pb_data`, et comprendre le risque lié à l'utilisation de SQLite sur GCS Fuse |
| Lab 12 — Backend de base de données | Confirmer à partir du service en cours d'exécution que PocketBase ne possède pas de base de données Cloud SQL, et identifier les paramètres de ce groupe qui sont sans effet |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation ainsi qu'un job planifié qui rapporte la taille de `/pb_data` à partir du bucket de stockage |
| Lab 14 — Observabilité et santé | Ajuster les sondes `/api/health` de PocketBase, créer un test de disponibilité et une politique d'alerte personnalisée |
| Lab 23 — VPC Service Controls et journaux d'audit | Activer la journalisation détaillée des audits et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé |
