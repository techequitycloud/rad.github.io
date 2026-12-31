---
title: "Penpot sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Penpot sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Penpot_CloudRun.md @ ce7fdd13 sha256:def414eee486 -->

# Penpot sur Cloud Run — Guide de lab {#penpot-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Penpot_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, la plus grande partie étant consacrée à l'attente du premier build ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 7 à 8 heures.

Penpot est une plateforme de design et de prototypage open source — design vectoriel, prototypes interactifs et bibliothèques de composants partagés, édités dans le navigateur et de manière collaborative en temps réel. Le module **Penpot sur Cloud Run** le déploie sous la forme d'**un service Cloud Run v2 (gen2) avec trois conteneurs**, suivant la structure Docker propre à Penpot :

- **`frontend`** — le conteneur d'entrée (ingress), `penpotapp/frontend:<application_version>` sur le port 8080 :
  nginx servant l'application web et effectuant un proxy vers `/api` et `/ws` pour le backend et l'exportateur sur `localhost`. Le module corrige les tampons du proxy nginx avant le démarrage (les en-têtes de réponse de Cloud Run dépassent les valeurs par défaut) et crée une feuille de style de thème optionnelle vide.
- **`backend`** — `penpotapp/backend:<application_version>`, l'API Java sur `localhost:6060`. Un
  petit wrapper de démarrage construit `PENPOT_DATABASE_URI` à partir des variables de base de données injectées (l'IP privée de l'instance), `PENPOT_REDIS_URI` à partir de `REDIS_HOST`, puis exécute le script de démarrage propre à Penpot. Penpot applique lui-même ses migrations de base de données au démarrage.
- **`exporter`** — `penpotapp/exporter:<application_version>`, Chromium sans tête (headless) sur
  `localhost:6061` pour les exports PDF/PNG/SVG.

Les trois images sont préconstruites (pas d'étape Cloud Build). Autour d'elles, la configuration partagée de Penpot ajoute un **job `db-init`** (rôle et base de données), un **job `penpot-first-admin`** qui crée le premier compte, un **`PENPOT_SECRET_KEY`** généré, et un bucket privé **`gcs-$SERVICE-assets`**,
que Penpot n'utilise pas : les images et polices importées vont sur le disque réseau partagé (NFS), où le backend et le frontend peuvent tous deux les lire. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du module socle App_CloudRun.

Deux choix de câblage sont importants tout au long du lab :

- **Redis est obligatoire.** Penpot l'utilise pour la collaboration en temps réel (pub/sub WebSocket) et l'exportateur. Lorsque `redis_host` est vide, Redis réside sur la VM du serveur NFS `Services_GCP`. Le même serveur héberge le disque partagé contenant les imports de Penpot, de sorte que `enable_nfs` utilise par défaut `true`.
- **L'adresse publique de Penpot est fixée à l'URL `run.app` prévue**
  (`https://<service>-<project-number>.<region>.run.app`) : le module la calcule et la transmet
  aux trois conteneurs en tant que `PENPOT_PUBLIC_URI`. Ouvrez Penpot à cette adresse.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de design de Penpot. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, sa durée et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploitation, observation, dépannage et suppression (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Penpot depuis la plateforme RAD, vous connecter avec le premier compte et localiser chaque ressource qu'elle provisionne, y compris les trois conteneurs de son service Cloud Run unique.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployé.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépannage et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, la mise en réseau Cloud SQL, la VM du serveur NFS qui exécute également Redis, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Toute autre saisie — y compris tout ce qui concerne les labs de fonctionnalités — est modifiée ultérieurement avec **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les entrées indiquées par le lab et soumettez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les fragments HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme compatibles avec la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (Appliquer la sécurité des mises à jour) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection (guardrail) en action.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** (Retour arrière) avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; par conséquent, répétez vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérification par la relecture de l'objet déployé.** Un apply réussi (vert) prouve seulement que Terraform s'est terminé. Chaque étape de *vérification* lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé que plusieurs paramètres s'appliquaient proprement sans aucun effet ; la relecture (read-back) est le seul signal fiable.
- **Les variables du Groupe 0 ne sont jamais affichées sur le formulaire** — elles sont définies par la plateforme ou par un module wrapper. Voir [l'annexe](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Déploiement du socle [Automated] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Penpot (Cloud Run)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut, et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme met en miroir l'image frontend dans Artifact Registry, crée le mot de passe de la base de données
   et `PENPOT_SECRET_KEY`, le bucket `assets`, exécute les jobs `db-init` et `penpot-first-admin` et
   démarre le service.
   Le conteneur backend démarre en premier et doit ouvrir le port 6060 avant que le frontend ne démarre ; lors de son
   premier démarrage, Penpot crée son schéma. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL
   domine lorsque `Services_GCP` ne la fournit pas déjà).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent
   de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~penpot" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~${SERVICE}$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

Le socle avec les valeurs par défaut : trois conteneurs dans une révision — frontend 1 vCPU / 512 Mo,
backend 2 vCPU / 2 Go (tas JVM 512 Mo–1 Go), exporter 1 vCPU / 2 Go — processeur basé sur les requêtes
(`cpu_always_allocated = false`), passage à zéro (`min_instance_count = 0`), une instance au maximum,
un délai d'attente des requêtes de 3 600 secondes (WebSockets), une sonde de démarrage TCP sur le frontend et aucune sonde de vivacité ; la socket Cloud SQL montée à `/cloudsql` (Penpot se connecte via l'IP privée
à la place), le partage NFS à `/opt/data` dans le frontend et à `/mnt/nfs` dans le backend, et deux buckets : `gcs-$SERVICE-assets` et le
bucket `gcs-$SERVICE-backups` du socle.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) — la limite est fixée par la limite GCP de 30 caractères pour l'ID de compte de service. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Task 2 — Accès et vérification du socle [Manual] {#task-2--access--verify-the-baseline-manual}

1. Confirmez le service et ses trois conteneurs :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(status.conditions[0].type,status.conditions[0].status)"            # Ready True
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.spec.containers[].name)"                                # three names: the frontend, backend, exporter
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$SERVICE_URL/"            # 200 and the web app's size
   ```

   Dans l'enregistrement du 2026-09-08, l'URL du service a renvoyé l'application web Penpot (268 666 octets).

2. Vérifiez l'adresse attribuée à Penpot. `PENPOT_PUBLIC_URI` est l'URL
   `https://<service>-<project-number>.<region>.run.app` prédite, qui peut différer par sa forme de
   `$SERVICE_URL` ; les deux accèdent au même service, mais utilisez celle que Penpot a reçue dans le navigateur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; [print(c.get('name','main'), e['value']) for c in json.load(sys.stdin)['spec']['template']['spec']['containers'] for e in c.get('env',[]) if e['name']=='PENPOT_PUBLIC_URI']"
   ```

3. Vérifiez que le backend a démarré correctement et a trouvé sa base de données et Redis :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -i -E "migrat|redis|exception|error" | tail -20
   ```

4. Ouvrez l'adresse `PENPOT_PUBLIC_URI` et connectez-vous avec `admin@example.com` (ou votre
   `admin_email`). L'inscription est fermée, le job `penpot-first-admin` a donc créé ce premier compte avant
   l'ouverture du site ; il n'y a pas d'assistant de configuration. Son mot de passe se trouve dans le secret
   `secret-<prefix>-penpot-admin-password`, que la sortie `admin_password_secret` nomme :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~penpot-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --project="$PROJECT" --secret="$ADMIN_SECRET"
   ```

5. Voyez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~penpot" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Ne modifiez jamais `PENPOT_SECRET_KEY` à la légère** : il signe les sessions et les tokens de Penpot, et
   son remplacement déconnecte tout le monde.

---

## Part 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Penpot sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · lire le fonctionnement de la barrière IAM-deny facultative et comprendre pourquoi elle nécessite un accès au niveau de l'organisation.
**Temps :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite
`roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être
accordée qu'au niveau de la portée **organisation** (ou dossier) — un propriétaire de projet (Owner) ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM et recevant les notifications d'alerte de surveillance. |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice versa. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement de compte sur un déploiement en cours d'exécution peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, service et jobs sont étiquetés, et une politique de refus IAM (IAM deny) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du locataire perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : la personne qui effectue le déploiement et les administrateurs de secours (break-glass). (par exemple, ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "design" } # lowercase keys/values
dedicated_service_account_id = "penpot-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Apply {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: penpot-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~penpot-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Penpot still works under the new identity (secrets, database, shared disk)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Aller plus loin {#explore-further}

- Comparez avec le compte partagé du locataire : listez les rôles de `cloudrun-sa-*` de la même manière. Le
  compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du locataire ; le compte dédié
  est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$MASTER_SECRET" --project="$PROJECT"`.
- **Barrière (visite guidée en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`,
  le plan sonde d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est
  absent, il **échoue au moment du plan** avec un message indiquant la permission manquante, avant
  qu'une quelconque ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux
  ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de
  `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job ainsi que le service ; effectuez cette opération
  pendant une période creuse. Le vider ramène Penpot sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (sa portée est limitée à l'application) ; le
  compte partagé du locataire ne l'est pas.
- `support_users` constituent de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Le rétablissement du compte crée une nouvelle révision s'exécutant en tant que compte partagé ; le compte dédié
est supprimé par l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de Penpot, et suivre un changement de version à travers les trois images et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · épingler `application_version` et observer le déploiement d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"penpot"` | **Non** | Identifiant interne de l'application. Doit être en minuscules et sans espaces (par ex. « penpot »). |
| `display_name` | `"Penpot - Open Source Design Tool"` | Oui | Nom lisible par l'humain affiché dans l'UI de la plateforme. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"latest"` | Oui | Tag de version appliqué aux images de conteneur (par ex. « 2.3.0 », « latest »). |

**Ce que fait réellement chaque paramètre dans ce module.**

- `application_version` est le tag des **trois** images — `penpotapp/frontend`,
  `penpotapp/backend` et `penpotapp/exporter`. Elles sont préconstruites, de sorte qu'un changement de version récupère de nouvelles images au lieu d'exécuter un build. Conservez les trois sur une même release : le module ne permet pas de les définir séparément.
- `display_name` parvient au socle (foundation) en tant que nom d'affichage de l'application (tableaux de bord).
- `description` devient la description du service Cloud Run.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Penpot (lab)"
description         = "Penpot lab deployment"
application_version = "<a Penpot release tag>"   # 2.20.0 or newer; a tag published for penpotapp/frontend, backend and exporter
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. L'image du front-end est mise en miroir dans Artifact Registry, et une nouvelle révision démarre avec les trois nouvelles images ; lors de son premier démarrage, le back-end applique d'éventuelles nouvelles migrations de base de données. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; la gestion des images préconstruites est *vérifiée sur `Homepage`* (exé représentative du 18/11/2026). Cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[].image)"     # three images on your tag (the frontend from Artifact Registry)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description)"                               # Penpot lab deployment
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"       # 200
```

Vos projets et fichiers survivent : ils résident dans Cloud SQL et sur le disque partagé, et non dans la révision.

#### Pour aller plus loin {#explore-further-1}

- `latest` installe **2.20.0**, la release avec laquelle le module a été testé, de sorte que les images de la révision portent ce tag.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un nouveau service, une nouvelle base de données, un nouveau bucket et `PENPOT_SECRET_KEY`, et rend les anciens obsolètes (orphans).
- Les migrations de Penpot ne sont pas rétrogrades ; effectuez une sauvegarde (Lab 9) avant de modifier la version.
- `latest` ne suit pas la toute dernière release de Penpot : il reste sur celle testée jusqu'à ce que le module ne la change.

#### Rétablir {#revert-1}

```hcl
display_name        = "Penpot - Open Source Design Tool"
description         = "Penpot - Open-source design and prototyping platform"
application_version = "latest"   # 2.20.0. If you installed a newer release, keep that tag instead
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Penpot dans les limites de sa disposition à trois conteneurs, supprimer les démarrages à froid (cold starts), et déployer en toute sécurité avec du découpage de trafic (traffic splitting).

**Vous allez :** augmenter la mémoire du back-end · voir quel paramètre de CPU est fixe · maintenir une instance active (warm) · tagger et répartir le trafic entre révisions.
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance active (4 vCPU répartis sur les trois conteneurs) 24h/24 · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si les services Cloud Run sont déployés. Définissez à false pour provisionner uniquement l'infrastructure de support. |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU pour le conteneur back-end de Penpot (par ex. « 2000m »). |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire pour le conteneur back-end de Penpot (par ex. « 2Gi », « 4Gi »). |
| `cpu_always_allocated` | `false` | Oui | Lorsque défini sur true, le CPU est alloué en tout temps (cpu_idle=false, facturation basée sur l'instance). Par défaut à FALSE pour un démarrage à froid économique COLD-START (facturation basée sur les requêtes, couplé à min_instance_count=0) : le CPU n'est facturé que lors du traitement d'une requête et le service passe à zéro en cas d'inactivité. COMPROMIS : la collaboration multi-utilisateur en direct (WebSocket) est interrompue ; l'édition en solo et le moteur d'exportation fonctionnent à la demande. Définissez cette valeur à true ET min_instance_count>=1 pour rétablir un fonctionnement continu. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de back-end. Définissez sur 1 ou plus pour maintenir Penpot actif en vue d'une collaboration en temps réel. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances. REMARQUE : Penpot exécute front-end + back-end + exportateur en tant que 3 conteneurs dans le pod (~6 vCPU au total), que Cloud Run limite à 2 instances max ; assets-fs est également par instance, conservez donc cette valeur à 1 (singleton) à moins de déplacer les actifs (assets) vers un stockage partagé (par ex. 1). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `3600` | Oui | Durée maximale d'une requête en secondes. À augmenter pour les opérations d'exportation longues. Plage valide : 0–3600. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un side-car Cloud SQL Auth Proxy permettant des connexions par socket Unix vers Cloud SQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir les images de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Le serveur nginx front-end intégré de Penpot dessert HTTP/1.1, utilisez donc « http1 » (les WebSockets fonctionnent via HTTP/1.1 Upgrade sur Cloud Run). « h2c » envoie du HTTP/2 au conteneur, que le nginx HTTP/1.1 rejette (« PRI * HTTP/2.0 » -> 400) -> 502 « protocol error ». |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin à l'intérieur du conteneur pour le socket de Cloud SQL Auth Proxy. |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour les déploiements canary. La somme de toutes les entrées doit être égale à 100. Laisser vide pour la dernière révision uniquement. |

**Ce qui dimensionne quoi sur ce module.** Les trois conteneurs ont un CPU fixe : front-end 1 vCPU, back-end
2 vCPU, exportateur 1 vCPU — quatre au total, soit le maximum autorisé par une instance Cloud Run ici. **`cpu_limit`
n'est pas utilisé** : le module le surcharge pour chaque conteneur. `memory_limit` définit la mémoire du **back-end**
(par défaut 2 GiB) ; le front-end reste à 512 MiB et l'exportateur à 2 GiB. Augmentez
`jvm_max_heap` (Lab 5) conjointement avec `memory_limit`. `container_port` n'est pas le port sur lequel
Penpot écoute ici : l'entrée (ingress) est le front-end sur le port 8080, fixé par le module.

`cpu_always_allocated` a pour valeur par défaut `false`. La propre description de cette variable
par le socle répertorie Penpot parmi les modules devant la définir sur `true` ; cela n'a pas été mesuré sur ce
module.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
memory_limit         = "4Gi"     # backend container
cpu_always_allocated = true      # CPU between requests (WebSocket sessions, background work)
min_instance_count   = 1         # no cold starts: the JVM backend takes a while to start
max_instance_count   = 1
service_labels       = { tier = "design" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: |cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
```

Attendu : trois conteneurs avec `cpu` 1000m / 2000m / 1000m, le back-end à `memory: 4Gi`,
`minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'`, ainsi que votre label et votre annotation.
Confirmez ensuite qu'une instance reste active : attendez 20 minutes sans trafic et chronométrez une requête.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

#### Pour aller plus loin {#explore-further-2}

- **Découpage du trafic / canary.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur
  la précédente, avec un tag stable pour chacune :

  ```hcl
  max_instance_count = 2   # two revisions serve at once during a split
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`.
  L'application web de Penpot communique avec son propre `PENPOT_PUBLIC_URI`, de sorte qu'une page ouverte via une URL de tag envoie toujours ses appels d'API vers l'adresse principale.
- Définissez `cpu_limit = "4000m"` et appliquez : le CPU des conteneurs ne change pas — ce qui confirme son
  caractère inerte ici.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan (plan-time).

#### Points de vigilance {#watch-out-for-2}

- **Plus d'une instance n'a pas été testée.** La collaboration en temps réel entre instances passe
  par la publication/abonnement Redis (pub/sub) ; gardez `max_instance_count = 1` en dehors d'un canary.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 16 ; le ramener à 0
  le supprime.
- Chaque instance détient quatre vCPU, de sorte qu'une instance active grève sensiblement le quota de CPU régional Cloud Run.

#### Rétablir {#revert-2}

```hcl
memory_limit         = "2Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 1
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

---

### Lab 5 — Paramètres du module (Groupe 5) {#lab-5--module-settings-group-5}

Modifiez les feature flags de Penpot et le tas (heap) JVM du backend, puis lisez ces deux éléments depuis les conteneurs en cours d'exécution.

**Vous allez :** ajouter un feature flag · redimensionner le tas JVM au sein de la mémoire du backend · relire `PENPOT_FLAGS` et `JVM_OPTS` à partir de la révision.
**Durée :** 15–20 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `penpot_flags` | voir `variables.tf` | Oui | Feature flags Penpot séparés par des espaces. Contrôle l'inscription, la connexion, les utilisateurs de démonstration, etc. (par ex. 'disable-registration enable-login disable-demo-users') |
| `jvm_max_heap` | `"1g"` | Oui | Taille maximale du tas JVM pour le backend Penpot. Définie par rapport à memory_limit. (par ex. '1g' pour un conteneur de 2 GiB) |
| `jvm_min_heap` | `"512m"` | Oui | Taille initiale du tas JVM pour le backend Penpot. (par ex. '512m') |

**Ce que fait réellement chaque paramètre.**

- `penpot_flags` devient `PENPOT_FLAGS` sur le frontend, le backend et l'exportateur. Il s'agit de la liste de drapeaux `enable-…`/`disable-…` propre à Penpot, séparés par des espaces ; la valeur par défaut est `disable-registration enable-login disable-demo-users`. Un drapeau d'inscription défini ici est ignoré : `registration_open` décide si les visiteurs peuvent créer un compte.
- `jvm_max_heap` et `jvm_min_heap` deviennent `JVM_OPTS = "-Xmx<max> -Xms<min>"` sur le backend.
  Le tas doit tenir dans la limite `memory_limit` du backend (Lab 4) en laissant de la marge pour les propres besoins de la JVM ; les valeurs par défaut (1 Go dans 2 GiB) respectent cette règle.

#### Étape 1 — Configurer {#step-1--configure-3}

```hcl
registration_open = true   # visitors can create an account
jvm_max_heap = "1536m"
jvm_min_heap = "768m"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Une nouvelle révision ; le backend redémarre avec le nouveau tas. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`* concernant la manière dont les valeurs d'environnement parviennent à une révision ; ces deux paramètres Penpot n'ont pas été testés sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; [print(c.get('name','main'), e['name'], e.get('value')) for c in json.load(sys.stdin)['spec']['template']['spec']['containers'] for e in c.get('env',[]) if e['name'] in ('PENPOT_FLAGS','JVM_OPTS')]"
```

Attendez-vous à voir `PENPOT_FLAGS` avec votre liste sur les conteneurs qui l'emportent, et `JVM_OPTS -Xmx1536m -Xms768m` sur le backend. Ouvrez Penpot dans une fenêtre de navigation privée : le lien **Create an account** y figure désormais.

#### Pour aller plus loin {#explore-further-3}

- Définissez `jvm_max_heap` à une valeur supérieure à `memory_limit` et observez le démarrage du backend dans les journaux de la révision ; le conteneur est arrêté pour dépassement de mémoire plutôt que par une erreur signalée par la JVM.

#### Points de vigilance {#watch-out-for-3}

- Un drapeau mal orthographié est ignoré par Penpot sans générer d'erreur ; consultez les noms des drapeaux dans la documentation officielle de Penpot pour votre version.
- Lorsque l'inscription est ouverte, toute personne disposant de l'adresse peut créer un compte. Refermez-la après le test.

#### Rétablir {#revert-3}

```hcl
registration_open = false
jvm_max_heap = "1g"
jvm_min_heap = "512m"
```

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre correctement la configuration et les identifiants au conteneur, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · voir une variable en texte clair portant un nom d'identifiant être convertie en secret · ajouter une annotation de service et des étiquettes de service personnalisées.
**Durée :** 20–30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run. À utiliser pour la configuration Penpot non sensible. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Nombre de secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. (par ex. '2592000s' pour 30 jours) |

**Où vont les valeurs.** `environment_variables` atteint le frontend (le conteneur principal) et, via la configuration Penpot, le backend également, où une clé que vous définissez surcharge la valeur propre du module. Les clés destinées au backend de Penpot utilisent les noms `PENPOT_` de Penpot.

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

**Mise à jour**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets, et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et observez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'est pas pris en compte par les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), aucune rotation n'est effectuée.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis effectuez un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret créé par le module `LAB_PASSWORD` est supprimé par l'apply.

---

### Lab 7 — Paramètres du module (Groupe 7) {#lab-7--module-settings-group-7}

Fournissez à Penpot un serveur SMTP pour les invitations, les réinitialisations de mot de passe et les notifications, ainsi que le mot de passe requis.

**Vous allez :** activer le SMTP · transmettre le mot de passe SMTP en tant que secret · relire les paramètres de messagerie depuis le backend · envoyer un e-mail de test via Penpot.
**Durée :** 15–20 min · **Coût :** aucun · **Prérequis / configuration externe :** **un compte auprès d'un fournisseur de messagerie** (hôte, port, nom d'utilisateur et mot de passe). Non testé sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `smtp_enabled` | `false` | Oui | Active l'envoi d'e-mails SMTP pour les invitations et les notifications. |
| `smtp_from` | `""` | Oui | Adresse e-mail de l'expéditeur par défaut. (par ex. 'noreply@example.com') |
| `smtp_reply_to` | `""` | Oui | Adresse e-mail de réponse par défaut. |
| `smtp_host` | `""` | Oui | Nom d'hôte du serveur SMTP. (par ex. 'smtp.sendgrid.net') |
| `smtp_port` | `587` | Oui | Port du serveur SMTP. (par ex. 587 pour STARTTLS, 465 pour SSL) |
| `smtp_username` | `""` | Oui | Nom d'utilisateur pour l'authentification SMTP. |
| `smtp_use_tls` | `true` | Oui | Active STARTTLS pour les connexions SMTP. |
| `smtp_use_ssl` | `false` | Oui | Active SSL/TLS pour les connexions SMTP. |

**Ce que fait réellement chaque paramètre.** Avec `smtp_enabled = false` (la valeur par défaut), le backend reçoit uniquement `PENPOT_SMTP_ENABLED = "false"`. Avec `true`, le backend reçoit également `PENPOT_SMTP_DEFAULT_FROM`, `PENPOT_SMTP_DEFAULT_REPLY_TO`, `PENPOT_SMTP_HOST`, `PENPOT_SMTP_PORT`, `PENPOT_SMTP_USERNAME`, `PENPOT_SMTP_USE_TLS` et `PENPOT_SMTP_USE_SSL`. **Il n'y a pas de variable pour le mot de passe SMTP** : fournissez vous-même `PENPOT_SMTP_PASSWORD` via `secret_environment_variables` (Lab 6), comme décrit ci-dessous.

#### Étape 1 — Configurer {#step-1--configure-5}

Stockez d'abord le mot de passe dans Secret Manager, épinglé à votre région :

```bash
printf '%s' '<smtp-password>' | gcloud secrets create penpot-smtp-password --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
smtp_enabled  = true
smtp_host     = "smtp.<your-provider>"
smtp_port     = 587
smtp_username = "<smtp-user>"
smtp_use_tls  = true      # STARTTLS on 587
smtp_use_ssl  = false     # true (with port 465) for implicit TLS
smtp_from     = "penpot@<your-domain>"
smtp_reply_to = "penpot@<your-domain>"
secret_environment_variables = { PENPOT_SMTP_PASSWORD = "penpot-smtp-password" }
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Une nouvelle révision. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_CloudRun`* concernant la manière dont les valeurs en clair et les secrets parviennent à une révision ; l'envoi d'e-mails de Penpot n'a pas été testé sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; [print(c.get('name','main'), e['name'], e.get('value', '<secret>')) for c in json.load(sys.stdin)['spec']['template']['spec']['containers'] for e in c.get('env',[]) if e['name'].startswith('PENPOT_SMTP')]"
```

Attendez-vous à ce que le backend contienne les valeurs de `PENPOT_SMTP_*` et `PENPOT_SMTP_PASSWORD` sous forme de référence de secret. Utilisez ensuite **Forgot password** sur la page de connexion de Penpot pour votre compte et vérifiez votre boîte de réception, ou invitez un collègue dans votre équipe.

#### Points de vigilance {#watch-out-for-5}

- Si le mot de passe ne parvient qu'au frontend, le backend ne peut pas s'authentifier auprès du serveur de messagerie : vérifiez quels conteneurs listent `PENPOT_SMTP_PASSWORD` dans la sortie ci-dessus.
- Le port et le mode TLS doivent correspondre : 587 avec `smtp_use_tls = true`, ou 465 avec `smtp_use_ssl = true`.

#### Rétablir {#revert-5}

```hcl
smtp_enabled                 = false
smtp_host                    = ""
smtp_username                = ""
smtp_from                    = ""
smtp_reply_to                = ""
secret_environment_variables = {}
```

Supprimez ensuite le secret : `gcloud secrets delete penpot-smtp-password --project="$PROJECT" --quiet`.

---

### Lab 8 — Entrée réseau, VPC et IAP (Groupe 8) {#lab-8--ingress-vpc--iap-group-8}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Penpot et exiger une authentification Google avant que quiconque ne voie Penpot.

**Vous allez :** restreindre le trafic entrant (ingress) et observer la 404 distincte · choisir un mode de trafic sortant (egress) · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** nul · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic atteignent le service Cloud Run. Utilisez 'all' pour un accès public. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle le routage du trafic sortant via le VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification d'identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs ou comptes de service autorisés à accéder via IAP. |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. |

#### Étape 1 — Configurer {#step-1--configure-6}

Commencez par le trafic entrant (ingress) (pas de configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

Mise sur place, environ 2 minutes. Pas de modification de la base de données ni du stockage.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du module socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/` renvoie 200.

#### Pour aller plus loin {#explore-further-5}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Penpot.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est intentionnel : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Penpot inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Penpot (SMTP, récupérations de polices et d'images) via Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-6}

- Les trois 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = trafic entrant interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'appel (invoker) manquante ; la propre page 404 de Penpot = chemin erroné.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le composant `enable_cdn` du Lab 14.
- IAP ajoute une connexion en amont de Penpot ; Penpot requiert toujours sa propre connexion en aval.
- La collaboration en temps réel de Penpot utilise un WebSocket sur `/ws` ; vérifiez que deux utilisateurs connectés modifiant un fichier voient toujours les modifications de l'autre lorsque IAP est activé (non testé sur ce module).

#### Rétablir {#revert-6}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP rétablit la liaison d'invoker public.

---

### Lab 9 — Sauvegarde et maintenance (Groupe 9) {#lab-9--backup--maintenance-group-9}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le calendrier de sauvegarde et la rétention · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20–30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **No** | Déclenche une importation unique de base de données pendant le déploiement. |
| `backup_source` | `"gcs"` | **No** | Source pour l'importation de sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql') |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un simple nom de fichier, pas une URI gs:// : le module construit lui-même l'URI. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'backup.sql', '2024-01-15-dump.sql.gz') |

**`backup_file` est le fichier qu'une restauration lit**, sous forme de simple nom de fichier dans le bucket de sauvegardes du module. `enable_backup_import = true` restaure `gs://gcs-$SERVICE-backups/<backup_file>` (par défaut `backup.sql`) ; rien ne prépare ce fichier pour Penpot, vous devez donc d'abord télécharger votre dump sous ce nom (voir *Explore further*). La sauvegarde couvre la base de données, le disque partagé contenant les images et polices importées par Penpot, ainsi que les buckets du module (`backup_include_buckets`, activés par défaut).

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du module socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau calendrier, à une règle de cycle de vie unique qui efface uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime dans `backups/` les archives de plus de 21 jours et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'exportation.

#### Pour aller plus loin {#explore-further-6}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration via le module (non exécutée sur ce module).** Téléchargez un dump PostgreSQL en tant que `gs://gcs-$SERVICE-backups/backup.sql`, puis définissez `enable_backup_import = true` (avec `backup_source = "gcs"`, `backup_format = "sql"`) et appliquez ; remettez-le à `false` par la suite. Une restauration ne s'effectue que sur une base de données sans tables, utilisez-la donc sur un nouveau site. Penpot applique toutes les migrations plus récentes lors de son prochain démarrage.

#### Points de vigilance {#watch-out-for-7}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- Un dump de la base de données seule ne contient pas les images importées ; l'archive écrite par le job de sauvegarde, si.
- Activer `enable_backup_import` sans avoir téléchargé le fichier au préalable crée un job d'importation sans fichier à lire, ce qui fait échouer l'apply.
- Une importation qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir Lab 13, `database_password_length`) ; relancez `$SERVICE-db-create`.

#### Rétablir {#revert-7}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

### Lab 10 — CI/CD et intégration GitHub (Groupe 10) {#lab-10--cicd--github-integration-group-10}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et lire le paramètre sur le service et ses équivalents · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40 min et plus (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portée `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Personal Access Token GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée du déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Cloud Deploy Google Cloud géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien par défaut : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et se définit dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-8}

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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-8}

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-7}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : tous deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : avec le déclencheur fonctionnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-8}

- **Cela ne bloque rien par défaut.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconfiguré Cloud Deploy met en miroir son image comme le chemin direct.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-8}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 11 — Initialisation personnalisée et SQL (Groupe 11) {#lab-11--custom-initialisation--sql-group-11}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données Penpot dans le cadre d'un déploiement.

**Vous allez :** placer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts. Ce lab utilise le bucket de sauvegardes du module, `gcs-$SERVICE-backups` — et non `gcs-$SERVICE-assets`, qui appartient à la configuration de Penpot.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS lors du provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-9}

Placez deux scripts dont le second dépend du premier, de sorte qu'un mauvais ordre provoque un échec explicite.
Ils utilisent leur propre table et ne modifient pas les tables de Penpot :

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

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update**. Crée et exécute le job (~2-3 min).

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à voir `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-8}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et réexécutez avec `use_root = false`, puis `true`, pour observer quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-9}

- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables internes de Penpot de cette manière : ses migrations gèrent ce schéma.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-9}

Définissez `enable_custom_sql_scripts = false` et effacez le bucket/chemin ; faites un apply. Supprimez les fichiers mis en stage : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

### Lab 12 — Cloud Storage et NFS (Groupe 12) {#lab-12--cloud-storage--nfs-group-12}

> **Objectif :** découvrir où Penpot conserve ses fichiers téléversés, ajouter un bucket et un point de montage GCS Fuse, et comprendre pourquoi le partage NFS doit rester activé.

**Vous allez :** lire les paramètres de stockage du backend · ajouter un bucket et un point de montage GCS Fuse · observer les deux rôles du NFS ici.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés et des clés KMS ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation des mots de passe de base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe de la base de données avant de redémarrer le service. |
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne le bucket de ressources GCS de Penpot. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner pour l'application. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage partagé. Requis lorsqu'aucun redis_host externe n'est fourni. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin dans le conteneur pour le montage NFS. (ex. : '/mnt/nfs') |
| `nfs_instance_name` | `""` | **Non** | Nom de la VM GCE NFS existante. Laissez vide pour la découvrir automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS lors de la création automatique. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Points de montage de volumes GCS Fuse à l'intérieur du conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |

**Où Penpot stocke ses données.** Les projets, les fichiers et les comptes se trouvent dans Cloud SQL. Les images et polices téléversées vont sur le **disque partagé** : le backend les écrit dans `<nfs_mount_path>/assets` (`PENPOT_OBJECTS_STORAGE_BACKEND = "fs"`, `PENPOT_OBJECTS_STORAGE_FS_DIRECTORY = /mnt/nfs/assets`), et le frontend les transmet au navigateur depuis ce même dossier, qui y est monté à l'emplacement `/opt/data`. Le module crée également le bucket `gcs-$SERVICE-assets`, mais Penpot n'y écrit pas. Aucun téléversement n'a été effectué sur ce module pour ce lab.

Le **NFS** remplit donc deux fonctions : il héberge les téléversements et sa machine virtuelle serveur fait office d'hôte Redis par défaut. Désactiver `enable_nfs` sans `redis_host` fait échouer le plan ; avec `redis_host`, le site démarre, mais les téléversements vont alors dans un dossier à l'intérieur du conteneur et sont perdus lors d'un redémarrage.

**`enable_auto_password_rotation` et `rotation_propagation_delay_sec`** se trouvent dans ce groupe sur le formulaire, mais ils effectuent la rotation du mot de passe de la base de données ; le Lab 13 les détaille.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Apply {#step-2--apply-10}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-assets, gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the shared disk at /opt/data (frontend) and /mnt/nfs (backend), and /cloudsql
```

Examinez ensuite l'endroit où le backend stocke les fichiers téléversés :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; [print(c.get('name','main'), e['name'], e.get('value')) for c in json.load(sys.stdin)['spec']['template']['spec']['containers'] for e in c.get('env',[]) if e['name'].startswith('PENPOT_OBJECTS_STORAGE')]"
# expect on the backend: PENPOT_OBJECTS_STORAGE_BACKEND fs and PENPOT_OBJECTS_STORAGE_FS_DIRECTORY /mnt/nfs/assets
```

Dans Penpot, créez un fichier et glissez une image sur le canvas. Forcez une nouvelle révision et rouvrez le fichier : l'image doit toujours se charger, car elle se trouve sur le disque partagé et non dans la révision.

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

(La **mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.) Cette vérification du téléversement et du rechargement n'a pas été exécutée sur ce module.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-assets" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-10}

- **Ne redéfinissez pas `assets` dans `storage_buckets`.** Votre saisie l'emporterait sur celle du module et pourrait modifier ses paramètres ; la liste par défaut est vide pour cette raison.
- Supprimer une entrée que vous avez ajoutée supprime ce bucket et son contenu (`force_destroy` est défini sur true par défaut).
- `gcs_volumes` se monte dans le conteneur du frontend (nginx) ; le backend de Penpot ne le lit pas.
- Ne désactivez pas `enable_nfs` : les téléversements y résident, de même que le Redis par défaut (Lab 17).

#### Revenir en arrière {#revert-10}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media`.

---

### Lab 13 — Backend de base de données (Groupe 13) {#lab-13--database-backend-group-13}

> **Objectif :** trouver l'identité de la base de données de Penpot, voir quels paramètres la nomment réellement, et faire pivoter son mot de passe automatiquement sans perturber Penpot.

**Vous allez :** lire les variables de base de données à partir desquelles le backend construit sa connexion · confirmer quelles variables sont inertes · activer la rotation automatique du mot de passe (les deux paramètres du Lab 12) et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Penpot nécessite PostgreSQL. |
| `db_name` | `"penpot"` | Oui | Nom de la base de données PostgreSQL à créer. (ex. : 'penpot') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"penpot"` | Oui | Utilisateur de base de données pour Penpot. (ex. : 'penpot') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |

**`db_name` et `db_user` ne nomment rien.** Le socle crée toujours la base de données et l'utilisateur avec des noms dérivés du nom du service (`$SERVICE`, les tirets sont convertis en underscores) et les injecte sous forme de `DB_NAME` et `DB_USER`. Le wrapper de démarrage du backend construit `PENPOT_DATABASE_URI = postgresql://$DB_IP:5432/$DB_NAME` et définit le nom d'utilisateur et le mot de passe à partir de `DB_USER` et `DB_PASSWORD` — Penpot se connecte donc via TCP à l'**IP privée** de l'instance ; le socket Cloud SQL situé à `/cloudsql` est monté mais n'est pas utilisé. Penpot fonctionne exclusivement avec PostgreSQL : **ne modifiez pas `database_type`.**

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_auto_password_rotation  = true     # Group 12 on the form
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Apply {#step-2--apply-11}

**Mise à jour**. Ajoute le job de rotation, un service de répartition (dispatcher), un déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The variables the backend builds its connection from
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_IP = <private IP>`, `DB_NAME` et `DB_USER` soient égaux au nom du service avec des underscores, et que `DB_PASSWORD` soit une référence de secret. Le backend hérite de ces éléments du conteneur principal.

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne indiquant la fin de la rotation (rotation-complete), à une nouvelle version `ENABLED` et à la précédente `DISABLED` (conservée pour le retour arrière). Les instances lisent le mot de passe au démarrage, alors forcez une nouvelle instance (effectuez une **mise à jour** avec un changement sans incidence, comme `environment_variables = { ROTATION_CHECK = "1" }`), puis connectez-vous à Penpot et ouvrez votre liste de projets, qui lit la base de données. Vérifiez les journaux pour détecter d'éventuelles erreurs de connexion :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep -i -E "password authentication|PSQLException|connection refused" || echo "no DB auth errors"
```

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-11}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour changer les mots de passe.
- **Ne modifiez pas `database_type`.** Penpot fonctionne exclusivement avec PostgreSQL.

#### Revenir en arrière {#revert-11}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

### Lab 14 — Cloud Armor, domaines et Artifact Registry (Groupe 14) {#lab-14--cloud-armor-domains--artifact-registry-group-14}

> **Objectif :** créer un équilibreur de charge HTTPS global avec un pare-feu d'application web et un CDN optionnel devant le service, et constater pourquoi l'adresse publique fixe de Penpot le limite.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder au service sur un nom d'hôte `nip.io` automatique · prouver que les sondes d'attaque XSS et d'injection SQL sont bloquées · voir ce qu'il advient de l'adresse propre de Penpot.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé requiert un DNS que vous maîtrisez.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. 0 pour désactiver. |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec le module socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. 0 pour désactiver.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec le module socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

**À lire en premier.** L'adresse publique de Penpot (`PENPOT_PUBLIC_URI`) est fixée par le module à l'URL prévue `run.app`, et ce lab ferme cette URL (le trafic entrant ne passe plus que par l'équilibreur de charge). L'application web Penpot effectue ses appels d'API vers cette adresse, par conséquent **attendez-vous à ce que Penpot cesse de fonctionner via l'équilibreur de charge** — la page se charge, mais la connexion et l'édition appellent l'URL fermée. Le module ne propose aucun paramètre pour modifier cette adresse ; contourner `PENPOT_PUBLIC_URI` via `environment_variables` (lab 6) n'a pas été testé. Utilisez ce lab pour comprendre le fonctionnement de l'équilibreur de charge et du WAF, puis faites un retour arrière.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Prévoyez environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                # 200: the web app shell
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                                       # 404
```

Résultat attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le débit, et les deux URLs de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-11}

- **Domaine personnalisé :** créez un enregistrement `A` pour `penpot.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["penpot.<your-domain>"]`. Surveillez le certificat à l'aide de `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection en action.

#### Points de vigilance {#watch-out-for-12}

- **Les règles du WAF mettent environ 5 à 10 minutes à se propager** après l'apply ; les sondes peuvent renvoyer 200 jusque-là. Patientez avant de conclure que la règle ne fonctionne pas.
- Penpot ne tient pas compte de l'hôte transmis : il continue d'utiliser l'URL fermée `run.app` (voir la remarque ci-dessus).
- Le test de disponibilité (lab 16) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (lab 8).

#### Rétablir {#revert-12}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 15 — Jobs d'initialisation et contrôles de santé (Groupe 15) {#lab-15--initialization-jobs--health-checks-group-15}

> **Objectif :** ajouter votre propre job unique après `db-init` de Penpot.

**Vous allez :** enchaîner un job après `db-init` · lire l'ordre d'exécution des jobs · constater que les propres jobs du module restent en place.
**Durée :** 20 min · **Coût :** faible · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés pendant le déploiement pour initialiser l'application. Penpot exécute ses propres migrations de base de données au démarrage. |

Le module exécute toujours deux jobs qui lui sont propres : `db-init` (`postgres:15-alpine`), qui crée le rôle de base de données et la base de données de Penpot, et `penpot-first-admin` (l'image du backend), qui s'exécute ensuite et crée le premier compte sur un site qui n'en a aucun. Penpot applique lui-même son schéma au démarrage du backend. Les jobs que vous listez ici sont **ajoutés** à ceux-ci ; un job portant le même nom remplace le job intégré.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
# Added to the module's own jobs
initialization_jobs = [
  { name = "post-init", image = "busybox:1.36", command = ["sh", "-c"],
    args = ["echo post-init ran"], depends_on_jobs = ["db-init"], execute_on_apply = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Exécute les jobs du module et `post-init`, qui attend `db-init` (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-(db-init|penpot-first-admin|post-init)$"
for J in db-init penpot-first-admin post-init; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "DB init complete|Proxy shutdown|Sample"
```

Résultat attendu : `penpot-first-admin` et `post-init` s'exécutent après `db-init`, et le log `db-init` indique `PostgreSQL DB init
complete.` — et **non** `Sample DB Init complete.`, qui correspond au texte fictif (placeholder) du module socle et signifierait que le script de Penpot ne s'est pas exécuté.

#### Pour aller plus loin {#explore-further-12}

- Définissez `execute_on_apply = false` sur `post-init` : le job est toujours créé, mais l'apply ne l'exécute plus ; exécutez-le vous-même avec `gcloud run jobs execute "$SERVICE-post-init" --project="$PROJECT" --region="$REGION" --wait`.

#### Points de vigilance {#watch-out-for-13}

- **L'un de vos jobs nommé `db-init` ou `penpot-first-admin` remplace le job intégré.** Sans `db-init` de Penpot, un déploiement frais ne dispose d'aucun utilisateur de base de données et Penpot ne peut pas démarrer.
- Un chemin `script_path` relatif est résolu à partir du répertoire du module socle (`modules/App_CloudRun`).
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512 Mo ; les jobs d'initialisation s'exécutent entièrement avant la création du service sur Cloud Run.

#### Rétablir {#revert-13}

```hcl
initialization_jobs = []
```

`post-init` est supprimé ; les propres jobs du module sont conservés.

### Lab 16 — Observabilité et santé (Groupe 16) {#lab-16--observability--health-group-16}

> **Objectif :** comprendre comment les sondes de Penpot sont configurées, obtenir un test de disponibilité qui vous envoie des alertes,
> et ajouter votre propre alerte sur une métrique.

**Vous allez :** lire les sondes actives · voir quelles variables de sonde sont actives · créer un test de disponibilité
sur `/` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage pour le backend Penpot. Utilise TCP (port 6060) car Penpot 2.x n'expose pas de point de terminaison de santé HTTP non authentifié. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité pour le backend Penpot. Désactivée par défaut — Cloud Run ne prend pas en charge les sondes de vivacité TCP et Penpot 2.x n'a pas de point de terminaison de santé HTTP non authentifié. |
| `startup_probe_config` | voir `variables.tf` | Oui | Autre configuration de sonde de démarrage. A priorité sur startup__probe lorsque les deux sont définies. |
| `health_check_config` | voir `variables.tf` | Oui | Autre configuration de sonde de vivacité. A priorité sur liveness_probe lorsque les deux sont définies. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité de Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte à seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service via
la configuration de Penpot ; `startup_probe_config` et `health_check_config` ne sont **pas utilisés**,
quelles que soient leurs descriptions concernant la priorité. La sonde de démarrage est **TCP** sur le conteneur
d'entrée — le frontend sur le port 8080 — toutes les 5 s, jusqu'à 40 échecs. Le frontend ne démarre
qu'après que le backend a ouvert le port 6060 et le port de l'exportateur 6061 (chaque sidecar a sa propre
vérification de démarrage TCP), de sorte qu'une révision prête signifie que les trois sont à l'écoute. La sonde de vivacité est
**désactivée** : Penpot n'a aucun point de terminaison de santé non authentifié sur lequel le module s'appuie.

Le chemin par défaut de `uptime_check_config` est `/api/health` ; utilisez plutôt `/`, auquel le frontend
répond avec l'application web.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "penpot-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|port:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : un `startupProbe` avec `tcpSocket` sur le frontend et une vérification de démarrage TCP sur chaque
sidecar, aucun `livenessProbe`, un test de disponibilité `$SERVICE-uptime-check` sur `/` par rapport à l'hôte
du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 14 est appliqué), et une politique
`$SERVICE-penpot-request-volume`. Dans la console, **Monitoring → Uptime checks** montre que le test
réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-13}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est délibéré — un
  test ciblant un service à mise à l'échelle à zéro (scale-to-zero) signale soit qu'il est arrêté pendant qu'il dort, soit le maintient actif
  et le facture silencieusement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-14}

- Ne pointez pas un test de disponibilité sur `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- Prévoyez une marge généreuse pour le démarrage : le backend est une JVM et exécute des migrations lors de son premier démarrage.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-14}

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 17 — Cache Redis (Groupe 17) {#lab-17--redis-cache-group-17}

> **Objectif :** découvrir les variables Redis dont dépend Penpot, et la manière dont un mot de passe Redis parvient au backend.

**Vous allez :** lire les variables Redis injectées · voir comment le backend construit son URI Redis ·
découvrir ce que modifie `redis_auth`.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis comme bus d'événements pub/sub WebSockets de Penpot. Obligatoire pour la collaboration en temps réel lors de l'exécution de plusieurs instances de backend. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS (par défaut). Utilisez une instance Memorystore pour la production. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide pour les instances non authentifiées. La définition d'une valeur MODIFIE également ce que le module socle injecte : tant qu'il est vide, le module socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent la construire lui-même en y intégrant le mot de passe. |

**Redis est obligatoire pour Penpot** — la collaboration en temps réel et l'exportateur l'utilisent. Conservez
`enable_redis = true` ; ce paramètre n'est pas modifiable en toute sécurité. Le backend et l'exportateur définissent leur propre
`PENPOT_REDIS_URI` au démarrage :

- Lorsque `redis_auth` et `redis_host` sont vides et qu'un mot de passe est défini sur le Redis partagé du tenant, ils récupèrent
  l'adresse de la plateforme, qui contient ce mot de passe et atteint le conteneur sous forme de secret.
- Lorsque `redis_auth` est défini, le module fournit `PENPOT_REDIS_URI` avec votre mot de passe sous forme de secret, et les
  wrappers de démarrage le conservent.
- Sinon, ils construisent `redis://$REDIS_HOST:$REDIS_PORT/<database>` sans mot de passe (en se repliant sur
  `NFS_SERVER_IP`).

`redis_auth` décrit un serveur Redis qui vous appartient : définissez-le conjointement avec `redis_host`. Avec un mot de passe
que le serveur ne connaît pas, Penpot ne peut pas se connecter. Cela a été déduit du code, et non testé.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_redis = true
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
# Penpot cannot use Redis while this made-up password is set: read the variables, then revert
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-14}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-15}

- Une application qui lit uniquement `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application incapable de se connecter tandis que le déploiement réussit.
- Ne définissez pas `enable_redis = false` : Penpot a besoin de Redis.

#### Rétablir {#revert-15}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` réapparaît et le secret d'authentification est supprimé.

---

### Lab 18 — VPC Service Controls et journalisation d'audit (Groupe 18) {#lab-18--vpc-service-controls--audit-logging-group-18}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20–30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP du projet. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **même si vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-15}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'Explorateur de journaux (Logs Explorer) — elle n'existe qu'avec la journalisation d'audit activée.

#### Points de vigilance {#watch-out-for-16}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-16}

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
   le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données ne sont plus synchronisés (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également relancés à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 9).

7. **Ouvrez une session de base de données** pour inspection ou maintenance. L'instance partagée n'utilise généralement que des adresses IP privées, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une adresse IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service toujours actif (always-on) consomme du quota de CPU Cloud Run 24 h/24 et 7 j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro réinstance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis l'interface de ligne de commande ou l'Explorateur de journaux :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une réinstance active (Lab 16) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et consultez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 18), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Ce sont des
diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée dans
le conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses
  journaux pour y détecter des erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un `container_port` incorrect ou une sonde de santé (startup probe) sur un chemin que l'application ne dessert pas empêche la révision d'être jamais prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (Lab 8) — erreur 404 de l'application, erreur 404 de Google (`run.invoker` manquant ou chemin géré par le front-end tel que `/healthz`), ou erreur 404 d'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **La page se charge mais la connexion ou l'édition échoue :** le front-end sert `/` de son côté ; lisez les lignes de journaux du back-end dans `gcloud run services logs read` pour y trouver les erreurs de base de données ou de Redis.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **La collaboration en temps réel ou les exportations échouent :** Redis est inaccessible, ou `redis_auth` ne correspond pas au mot de passe du serveur (Lab 17).
- **Échec du test de disponibilité (uptime check) sur un service sain :** il sonde `/healthz` à travers le front-end ; utilisez `/` (Lab 16). Aucun test de disponibilité du tout : le service passe à zéro réinstance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 12) — un point de montage sur le mauvais chemin a l'air sain mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 14).
- **L'apply échoue sur IAP, le périmètre (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes-fous se déclenchent avant toute modification (Labs 8, 2, 14).
- **Échec de la compilation ou de la mise en miroir de l'image :** consultez l'historique Cloud Build pour trouver le journal
  du build en échec sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et
  assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec un périmètre activé, toute identité extérieure à `fence_administrators` se voit refuser l'accès par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de CPU Cloud Run régional est épuisé par les services toujours actifs ; réduisez la voilure des autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître
les subtilités propres à chaque paramètre.

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [Supprimer]) : cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne possède pas ; supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Secret `penpot-smtp-password` que vous avez créé | `gcloud secrets delete penpot-smtp-password --project="$PROJECT"` |
| Lab 8 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; inoffensif |
| Lab 10 | L'attestateur Binary Authorization / clé KMS créée par le module s'il était absent | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 11 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 14 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 18 | Politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et exécutez de nouveau **Delete** [Supprimer].

---

### Notes spécifiques à Penpot pour les tâches 3 à 6 {#penpot-specific-notes-for-tasks-36}

- **Mise à niveau de Penpot.** Épinglez `application_version` à un tag de version (Lab 3) ; les trois images évoluent ensemble, et le backend applique ses migrations au démarrage de la nouvelle révision. Effectuez d'abord une sauvegarde (Lab 9) : une migration ne peut pas être annulée par un retour arrière (rollback) de la révision.
- **La révision ne devient jamais prête.** Le frontend attend le backend (port 6060) et l'exporter (6061). Lisez le journal de révision pour le démarrage du backend : une erreur de base de données indique la connexion IP privée ou `db-init` ; une erreur Redis indique que la VM NFS/Redis ne s'exécute pas ou que `redis_host` est incorrect (Lab 17) ; un conteneur arrêté pour cause de mémoire insuffisante indique que `jvm_max_heap` ne correspond pas à `memory_limit` (Lab 5).
- **Page blanche ou « Failed to fetch ».** L'application web appelle `PENPOT_PUBLIC_URI` ; si cette adresse est fermée (trafic entrant du Lab 8, équilibreur de charge du Lab 14) ou diffère de celle du navigateur, les appels API échouent.
- **Le journal `db-init` indique `Sample DB Init complete.`.** Le site a été mis à jour pour la dernière fois avant que le module n'exécute le script propre à Penpot : appliquez une mise à jour (**Update**) (Lab 15).
- **Démantèlement (tear-down).** La suppression du déploiement supprime la base de données Penpot, son dossier sur le disque partagé contenant chaque image et police importée, ainsi que ses buckets, y compris les sauvegardes. Effectuez d'abord une sauvegarde (Lab 9) et copiez-la hors du projet si vous pensez en avoir besoin.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable lors d'une mise à jour | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf si vous personnalisez le module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé de Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore / Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée devrait demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à emprunter (impersonation) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `container_port` | `6060` | Oui | Port TCP sur lequel le backend Penpot écoute à l'intérieur du conteneur. Défini par défaut à 6060. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le bucket de sauvegardes. Définir ceci ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
| `cron_jobs` | `[]` | Oui | Tâches récurrentes planifiées déployées en tant que jobs Cloud Run. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP / de bouclage (loopback) que la communication de service à service Cloud Run ne peut pas transporter, par exemple un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal en tant que `<NAME>_URL` (ou `output_env_var_name`). Le trafic entrant (ingress) par défaut est strictement interne. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom lisible par l'homme pour l'interface utilisateur de la plateforme et les tableaux de bord. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY` (uniquement lorsque `Services_GCP` n'a pas configuré la politique). |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | `custom` compile l'application d'exemple avec Cloud Build ; `prebuilt` déploie `container_image` tel quel. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (optionnel `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Idem ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données termine son exécution avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se figer jusqu'au délai d'attente externe du build. Définissez-le au moins sur le temps d'attente de la tâche du job multiplié par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome (standalone). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (renforcement de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'il est appelé depuis un module wrapper, et non directement à partir de cette variable. Définir cette variable lors du déploiement autonome (standalone) d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche de texte par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé depuis un module wrapper, et non directement à partir de cette variable. Définir cette variable lors du déploiement autonome (standalone) d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré** (en mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle (foundation) `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et d'étiquettes de coût, et exécution de Penpot avec son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommage de ce que voient les opérateurs, épinglage de la version de Penpot, et traçage des trois images et de la révision produite |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement de la mémoire du backend, observation des paramètres d'exécution figés par la disposition à trois conteneurs, suppression des démarrages à froid et répartition du trafic entre les révisions |
| Lab 5 — Paramètres du module | Modification des indicateurs de fonctionnalités (feature flags) de Penpot et du tas JVM du backend, et lecture de ces deux éléments depuis les conteneurs en cours d'exécution |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation du déplacement automatique d'une variable nommée de type identifiant vers Secret Manager, et étiquetage/annotation du service |
| Lab 7 — Paramètres du module | Fourniture d'un serveur SMTP à Penpot pour les invitations et les réinitialisations de mot de passe, ainsi que du mot de passe nécessaire |
| Lab 8 — Ingress, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout d'une authentification Google en amont de Penpot |
| Lab 9 — Sauvegarde et maintenance | Reprogrammation de la sauvegarde de la base de données, déclenchement d'une sauvegarde à la demande, et identification du fichier réellement lu lors d'une restauration |
| Lab 10 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la règle associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 11 — Initialisation personnalisée et SQL | Préparation de scripts SQL ordonnés dans un bucket et exécution de ceux-ci par le module sur la base de données Penpot |
| Lab 12 — Cloud Storage et NFS | Localisation du stockage des imports de Penpot, ajout d'un bucket et d'un point de montage GCS Fuse, et explication de la nécessité de maintenir NFS actif |
| Lab 13 — Backend de base de données | Localisation de la base de données de Penpot et de ses identifiants, identification des paramètres qui les nomment réellement, et exécution de bout en bout d'une rotation automatique des mots de passe |
| Lab 14 — Cloud Armor, domaines et Artifact Registry | Construction de l'équilibreur de charge HTTPS global, du WAF et du CDN en amont du service, et analyse des limites imposées par l'adresse publique fixe de Penpot |
| Lab 15 — Jobs d'initialisation et sondes de santé | Chaînage de votre propre job après le job `db-init` de Penpot et vérification du maintien des jobs du module |
| Lab 16 — Observabilité et santé | Lecture des sondes de Penpot, création d'un test de disponibilité sur `/` et ajout d'une règle d'alerte personnalisée |
| Lab 17 — Cache Redis | Découverte des variables Redis dont dépend la collaboration en temps réel de Penpot, et explication de la transmission d'un mot de passe Redis au backend |
| Lab 18 — Contrôles de service VPC et journaux d'audit | Activation des journaux d'audit détaillés, tentative de mise en place d'un périmètre VPC-SC et vérification de sa création effective |
