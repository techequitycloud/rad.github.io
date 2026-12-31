---
title: "PhotoPrism sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer PhotoPrism sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/PhotoPrism_CloudRun.md @ ce7fdd13 sha256:6a7644f23cde -->

# PhotoPrism sur Cloud Run — Guide de lab {#photoprism-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/PhotoPrism_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 30 à 40 minutes, la majeure partie étant constituée par l'attente du premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 6 à 7 heures.

PhotoPrism est une photothèque autohébergée assistée par IA : elle indexe les photos et vidéos que vous importez, génère des miniatures et vous permet de les parcourir, de les rechercher et de les partager depuis une interface web. Le module **PhotoPrism sur Cloud Run** le déploie en tant qu'unique service Cloud Run v2 (gen2) à l'écoute sur le port 2342. Il n'a **pas de base de données Cloud SQL** : la configuration partagée de PhotoPrism définit `PHOTOPRISM_DATABASE_DRIVER = sqlite`, de sorte que l'index de la bibliothèque est un fichier SQLite intégré. Chaque élément d'état réside sous `/photoprism` — l'index SQLite et le cache dans `/photoprism/storage`, vos photos dans `/photoprism/originals`, le dossier d'importation dans `/photoprism/import` — et le module monte le bucket Cloud Storage `gcs-$SERVICE-storage` sur `/photoprism` avec GCS Fuse, de sorte que ce bucket *est* la bibliothèque. Une instance est maintenue en cours d'exécution (`min_instance_count = 1`, ce qui évite un démarrage à froid pendant le chargement de l'index) et jamais plus d'une : une vérification du module fait échouer le plan si `max_instance_count` est supérieur à 1, car un fichier SQLite unique sur un bucket partagé n'a qu'un seul auteur.

Il s'agit d'une surcouche légère. Les éléments spécifiques à PhotoPrism proviennent de la configuration d'application PhotoPrism partagée : un Dockerfile sur une ligne buildé `FROM photoprism/photoprism`, épinglé au tag `261223` lorsque `application_version` vaut `latest` ; le port, l'environnement ci-dessus et le montage `/photoprism` ; des sondes HTTP sur `/api/v1/status` ; et un secret généré, le mot de passe administrateur initial, injecté sous la forme de `PHOTOPRISM_ADMIN_PASSWORD` avec le nom d'utilisateur provenant de `admin_username` (`PHOTOPRISM_ADMIN_USER`, par défaut `admin`). Il ne crée aucun job d'initialisation, aucun Cloud SQL et aucun Redis (la surcouche transmet `enable_redis = false`). Tout le reste — réseau, identité, sécurité et surveillance — provient du module socle App_CloudRun.

Ce lab consiste à exploiter le **module Cloud Run et la plateforme Google Cloud**, et non les fonctionnalités d'indexation, de reconnaissance faciale ou de partage de PhotoPrism. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion avec le mot de passe administrateur généré et la recherche de la bibliothèque dans le bucket de stockage. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (lab 4 = groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière. Trois groupes (7, 9 et 12) concernent principalement une base de données SQL que cette application ne possède pas ; ces labs montrent ce que font les garde-fous à la place.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer PhotoPrism avec les valeurs par défaut, se connecter avec le mot de passe administrateur généré et trouver chaque ressource créée | 30–40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter PhotoPrism sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler `application_version`, définir le nom d'utilisateur administrateur et l'URL publique du site, et retracer la nouvelle image et la nouvelle révision | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire pour l'indexation, comprendre pourquoi le module refuse une seconde instance et conserver l'instance chaude unique | 30–40 min | Uniquement si vous augmentez le processeur ou la mémoire | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant la propre authentification de PhotoPrism | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que la sauvegarde planifiée copie pour une application sans base de données, ce que fait l'importation d'une sauvegarde ici, et copier vous-même le bucket de la bibliothèque | 15–20 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + token ou installation d'App |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Observer le plan refuser du SQL personnalisé sur une application sans base de données, et découvrir ce que feraient les paramètres de découverte NFS dans ce groupe | 10–15 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant PhotoPrism, sur un domaine nip.io ou personnalisé, et pointer `site_url` vers celui-ci | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un second montage GCS Fuse sans perdre le montage `/photoprism`, et prouver qu'une photo importée survit à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer que l'application n'a pas de base de données Cloud SQL et que les paramètres de base de données sont inertes | 10 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation et un job planifié qui indique la taille de la bibliothèque à partir du bucket de stockage | 25 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes `/api/v1/status` et comprendre pourquoi le budget de démarrage est de dix minutes, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer PhotoPrism à partir de la plateforme RAD, vous connecter avec le mot de passe administrateur généré et localiser chaque ressource provisionnée par le module, y compris le bucket qui contient l'ensemble de la bibliothèque et son index SQLite.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a priseffet en consultant le service, le job, le bucket ou la politique déployés.
- Expliquer pourquoi cette application s'exécute avec exactement une instance, et quels paramètres du formulaire elle n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, l'Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tout autre paramètre — y compris l'ensemble des feature labs — se modifie ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple `photoprismdemo1a2b3c4d`) et les ressources associées à l'application d'après celui-ci : le bucket de stockage est `gcs-$SERVICE-storage`. Le secret du mot de passe administrateur est nommé à partir d'un *autre* suffixe de 8 caractères (`secret-photoprism<tenant_id><suffix>-photoprism-admin-password`), trouvez-le donc à l'aide d'un filtre plutôt que de construire son nom à partir de `$SERVICE`. La tâche 1 définit `SERVICE`, `SERVICE_URL` et `ADMIN_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les paramètres indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms des variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** déclenche un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** (Rétablir) avant de commencer le lab suivant — sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire. Pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply réussi indique seulement que Terraform a terminé. Chaque étape *Verify* lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'point de terminaison. Des tests groupés du socle (foundation) appelé par ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans aucun effet ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur (wrapper). Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **PhotoPrism (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image avec Cloud Build (un mince wrapper autour de l'image en amont `photoprism/photoprism`), crée le secret du mot de passe administrateur et le bucket `storage`, puis démarre le service avec ce bucket monté sur `/photoprism`. Il n'y a pas de base de données ni de job d'initialisation à attendre. Au premier démarrage, PhotoPrism crée son index SQLite et exécute toute sa chaîne de migrations. Chaque écriture dans le journal SQLite passe par GCS Fuse, ce qui est lent — la sonde de démarrage (startup probe) accorde environ dix minutes pour cela (Lab 14). Prévoyez globalement **15 à 25 minutes**, voire plus si `Services_GCP` doit être provisionné au préalable.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~photoprism" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~photoprism AND name~admin-password" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "Admin secret: $ADMIN_SECRET"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

La base de référence avec les valeurs par défaut : 1 vCPU / 2 GiB, **une instance toujours en cours d'exécution et jamais plus d'une** (`min_instance_count = max_instance_count = 1`), facturation du processeur basée sur les requêtes (ce wrapper ne déclare pas `cpu_always_allocated`, le paramètre `false` du socle s'applique donc), gen2, trafic public entrant (`ingress_settings = "all"`), pas de NFS, pas de Redis, pas de Cloud SQL, et le bucket `gcs-$SERVICE-storage` monté sur `/photoprism`. PhotoPrism s'exécute avec `PHOTOPRISM_AUTH_MODE = password`, l'URL est donc publique mais la bibliothèque se trouve derrière la propre authentification de PhotoPrism.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par tous les modules déployés sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex., prod, dev, t1) — la limite est fixée par la contrainte de GCP sur la longueur maximale de 30 caractères des ID de compte de service. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"   # expect 200
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$SERVICE_URL/"
   ```

   `/api/v1/status` est le chemin non authentifié que la sonde de démarrage et la sonde de vivacité appellent toutes les deux.
   L'enregistrement de test indique simplement que le service a été déployé et a traité du trafic ; il ne cite pas ces réponses. Sur la variante GKE, qui exécute la même image, `/` a répondu par un code **307** avec une redirection vers `/library/login` (enregistrement du 2026-08-12). Attendez-vous donc à une redirection plutôt qu'à une page provenant de `/`.

2. **Premier lancement.** Lisez le mot de passe administrateur généré, puis connectez-vous :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que **`admin`** (la valeur de `admin_username`) avec ce mot de passe. Le module le transmet à PhotoPrism en tant que `PHOTOPRISM_ADMIN_PASSWORD`, que PhotoPrism utilise comme mot de passe initial pour ce compte. Si vous modifiez le mot de passe dans PhotoPrism par la suite, le secret ne correspondra plus ; le module ne le relit pas.

3. **Trouver la bibliothèque dans le bucket.** Téléchargez une photo via l'interface web (**Library → Upload**), attendez qu'elle soit indexée, puis examinez le bucket depuis l'extérieur du conteneur :

   ```bash
   gcloud storage ls "gs://gcs-$SERVICE-storage/"
   # the bucket root is /photoprism: expect storage/ (SQLite index, cache, thumbnails) and originals/
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/originals/" | head
   ```

4. Vérifiez ce que le module a communiqué au conteneur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print({e['name']: e.get('value', '<secret>') for e in c['env'] if e['name'].startswith('PHOTOPRISM_')}); \
   print('port', c['ports'][0]['containerPort']); print([v['mountPath'] for v in c.get('volumeMounts', [])]); \
   print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   ```

   Attendu : `PHOTOPRISM_DATABASE_DRIVER = sqlite` ; `PHOTOPRISM_STORAGE_PATH`, `PHOTOPRISM_ORIGINALS_PATH` et `PHOTOPRISM_IMPORT_PATH` sous `/photoprism` ; `PHOTOPRISM_HTTP_PORT = 2342` ; `PHOTOPRISM_ADMIN_USER = admin` ; `PHOTOPRISM_ADMIN_PASSWORD` en tant que référence de secret ; `PHOTOPRISM_SITE_URL` vide (le lab 3 le configure) ; port `2342` ; un point de montage sur `/photoprism` ; `minScale` et `maxScale` tous deux à `1` ; `cpu-throttling` `true`.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter PhotoPrism sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · lire le fonctionnement de la protection optionnelle par refus IAM (IAM-deny fence) et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Temps :** 20 à 25 min · **Coût :** nul · **Prérequis / configuration externe :** la protection nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire (Owner) de projet ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et traits d'union) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle de refus IAM ne permet qu'à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources protégées de cette application lorsque fence_enabled est actif : la personne qui la déploie et les administrateurs d'urgence (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "photos" }  # lowercase keys/values
dedicated_service_account_id = "photoprism-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications d'étiquettes sur les ressources existantes ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: photoprism-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~photoprism-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# PhotoPrism still works under the new identity (the library bucket and the admin secret are reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"   # expect 200
gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-storage" --format=json | grep -c "photoprism-lab-sa@"   # expect 1 or more
```

Vérifié sur App_CloudRun (le groupe 2 est du code du socle appelé sans modification par ce module). La seule vérification spécifique à l'application est la dernière ligne : la nouvelle identité doit être capable de lire et d'écrire dans le bucket de la bibliothèque, sinon PhotoPrism démarre sur un point de montage qu'il ne peut pas utiliser. Il a également besoin du secret administrateur (`gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`).

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de toutes les applications du tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la règle IAM du secret administrateur pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`.
- **Protection (parcours en lecture seule si vous n'avez pas les rôles au niveau de l'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est absent, **l'opération échoue au moment du plan** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une règle de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération pendant une période creuse. Vider ce champ replace PhotoPrism sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors d'un destroy** (ce compte est propre à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` correspond à de véritables attributions IAM sur le projet, et non à de simples destinataires d'e-mails.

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

> **Objectif :** modifier le nom et le versionnage de l'application, attribuer son URL publique à PhotoPrism et suivre une montée de version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · définir `site_url` et le relire · observer ce que `admin_username` modifie et ne modifie pas · confirmer quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"photoprism"` | **Non** | Identifiant interne du service PhotoPrism. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et comporter de 1 à 20 caractères alphanumériques minuscules ou traits d'union. (ex. : 'photoprism', 'photoprism-prod') |
| `application_display_name` | `"PhotoPrism"` | Oui | Nom lisible par l'homme affiché dans l'interface de la plateforme et la console Cloud Run. (ex. : 'PhotoPrism') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement. (ex. : 'Gestion de photos PhotoPrism') |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker PhotoPrism. Utilisez 'latest' pour la version la plus récente ou épinglez une version spécifique. (ex. : 'latest', 'v1.9.0') |
| `admin_username` | `"admin"` | Oui | Nom d'utilisateur pour le compte administrateur initial de PhotoPrism (PHOTOPRISM_ADMIN_USER). Le mot de passe administrateur est généré et stocké dans Secret Manager, puis injecté en tant que variable d'environnement secrète PHOTOPRISM_ADMIN_PASSWORD. |
| `site_url` | `""` | Oui | URL publique du site PhotoPrism (PHOTOPRISM_SITE_URL), ex. : 'https://photos.example.com/'. Laissez vide pour permettre à PhotoPrism d'utiliser par défaut l'hôte de la requête. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "PhotoPrism (lab)"              # free text, safe to change any time
description              = "Lab: photo library"           # becomes the Cloud Run service description
application_version      = "261223"                       # was "latest" — a new tag forces a new build + revision
site_url                 = "<your SERVICE_URL>/"           # PHOTOPRISM_SITE_URL; note the trailing slash
```

Rôle de chacun des paramètres propres de ce module, lu à partir du code :

- `description` est transmis par la configuration partagée au socle en tant que description de l'application, qui est inscrite sur le service Cloud Run. Le paramètre `application_description` du socle (Annexe) n'est pas lu par ce wrapper.
- `application_version` atteint le Dockerfile en tant qu'argument de build `PHOTOPRISM_VERSION` (et non le paramètre générique `APP_VERSION`, défini par le socle et qui forcerait la valeur à `latest`). `latest` est traduit par le tag épinglé `261223` pour le build, de sorte que passer de `latest` à `261223` compile la même version sous un tag explicite. Les tags en amont de PhotoPrism sont basés sur les dates (`YYMMDD`) ; la valeur de `v1.9.0` dans l'exemple du champ ne respecte pas ce format.
- `site_url` devient `PHOTOPRISM_SITE_URL`, que PhotoPrism utilise pour construire des liens absolus (liens de partage, par exemple). Le module le laisse vide par défaut ; le commentaire de la configuration partagée indique que PhotoPrism se replie alors sur l'hôte de la requête. Ce comportement de repli n'a pas été mesuré pour ce guide, définissez donc l'URL que vous servez réellement.
- `admin_username` devient `PHOTOPRISM_ADMIN_USER`, le compte auquel appartient l'élément `PHOTOPRISM_ADMIN_PASSWORD` généré. Modifiez-le avant le premier déploiement si vous souhaitez un nom différent ; sur une bibliothèque existante, le modifier change uniquement l'information transmise à PhotoPrism au démarrage, et la façon dont PhotoPrism traite un compte administrateur déjà initialisé n'a pas été testée ici.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** avec le mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service sur place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/photoprism:261223 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 261223

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

```bash
# site_url reached the container
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 PHOTOPRISM_SITE_URL
```

La photo que vous avez importée à la tâche 2 se trouve toujours dans la bibliothèque après la nouvelle révision — la bibliothèque et son index résident dans le bucket, et non dans la révision. Vérifié sur App_CloudRun (montée de version → nouveau build et nouvelle révision) ; l'argument de build `PHOTOPRISM_VERSION` et le mapping `site_url` sont lus depuis le code de ce module.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et réappliquez : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute d'après le tag. Lisez plutôt le **condensé (digest)** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une recompilation nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire ne prévient pas. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un tout nouveau service, un nouveau bucket de stockage et un nouveau secret administrateur tout en détruisant les anciens — et l'ancien bucket correspond à l'intégralité de votre bibliothèque, originaux et index compris.
- `application_name` et `tenant_id` combinés doivent respecter la limite de 63 caractères pour le nommage — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Ristorez `application_display_name = "PhotoPrism"` et la valeur par défaut de `description`. Conserver `application_version = "261223"` est sans danger (il s'agit de la même version que celle compilée par `latest`) ; remettre `latest` déclenche un autre build. Conservez `site_url` si vous souhaitez des liens absolus corrects, ou remettez `""`.

---

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner PhotoPrism pour l'indexation, comprendre pourquoi il s'exécute sur une seule instance et maintenir cette instance chaude.

**Vous allez :** augmenter le processeur/la mémoire · relire la révision · observer le plan refuser une seconde instance · voir quels champs d'exécution sont actifs et lesquels sont du texte hérité.
**Durée :** 30–40 min · **Coût :** la valeur par défaut maintient déjà une instance en marche ; augmenter `cpu_limit`/`memory_limit` augmente le coût de cette instance jusqu'à ce que vous fassiez un retour arrière · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer PhotoPrism. |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur. (par ex. « 1000m », « 2000m ») |
| `memory_limit` | `"2Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. PhotoPrism charge les index vectoriels en mémoire ; dimensionnez cette valeur en fonction de vos collections. L'éditeur désactive la conversion TensorFlow/RAW en dessous d'environ 1 Gio et recommande 4 Gio ou plus pour l'indexation de grandes bibliothèques — 2 Gio constituent le minimum pour conserver les fonctionnalités d'indexation principales (reconnaissance faciale, support RAW) activées ; augmentez vers 4 Gio pour les grandes collections. (par ex. « 2Gi », « 4Gi ») |
| `min_instance_count` | `1` | Yes | Nombre minimal d'instances de conteneur Cloud Run à maintenir en vie. Définissez sur 1 ou plus pour éviter les démarrages à froid (cold starts) pendant le chargement de l'index PhotoPrism. (par ex. 1) |
| `cpu_always_allocated` | `false` | Yes | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs temporisés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run. Pour une instance unique de PhotoPrism, maintenez cette valeur à 1 pour la cohérence des données. (par ex. 1) |
| `container_port` | `2342` | Yes | Port TCP sur lequel le conteneur PhotoPrism écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. Par défaut : 2342 (serveur HTTP PhotoPrism). (par ex. 2342) |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pour une requête unique avant de renvoyer un délai d'attente (timeout) 504. Plage valide : 0–3600. (par ex. 300) |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource du service Cloud Run. (par ex. &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Yes | Étiquettes personnalisées appliquées spécifiquement à la ressource du service Cloud Run. (par ex. &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image du conteneur PhotoPrism dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Yes | Définit l'attribution du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez « http1 » pour HTTP/1.1 standard, ou « h2c » pour HTTP/2 en clair (requis pour gRPC PhotoPrism). (par ex. « http1 » ou « h2c ») |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — PhotoPrism n'a pas de base de données Cloud SQL. |

Ce que ces paramètres font sur ce module, d'après le code :

- `cpu_limit` et `memory_limit` sont les variables propres de ce module : la configuration partagée les convertit en limites de ressources du conteneur (le `container_resources` du socle dans l'annexe n'est pas lu par ce wrapper). `min_instance_count` et `max_instance_count` transitent également par la configuration partagée.
- `container_port` est transmis : le wrapper remplace le port de la configuration partagée par celui-ci. PhotoPrism lui-même est configuré pour écouter sur 2342 (`PHOTOPRISM_HTTP_PORT`), de sorte que toute autre valeur dirige Cloud Run et les deux sondes vers un port où rien n'écoute.
- Il n'y a **pas de `cpu_always_allocated`** dans le formulaire de ce module. Le wrapper ne le déclare pas, la valeur par défaut du socle (`false`, processeur basé sur les requêtes) s'applique donc toujours : l'instance obtient du processeur lorsqu'elle traite une requête et est limitée entre les requêtes.
- Deux descriptions ci-dessus sont du texte hérité : PhotoPrism n'a pas d'interface gRPC (conserver `container_protocol = "http1"`), et `cloudsql_volume_mount_path` n'est pas utilisé car il n'y a pas de Cloud SQL.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "2000m"   # 2 vCPU: faster indexing and thumbnail generation
memory_limit        = "4Gi"     # upstream's guidance for indexing larger libraries
min_instance_count  = 1         # the default: no cold start while the index loads
max_instance_count  = 1         # the default, and the only value the plan accepts
service_labels      = { tier = "photos" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise sur place (in-place) du service et **à une nouvelle révision**. Comptez environ 3 à 5 minutes, plus le temps nécessaire à PhotoPrism pour ouvrir son index sur la nouvelle instance.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"   # expect 200
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'true'` (processeur basé sur les requêtes — aucun paramètre ici ne le modifie), ainsi que votre étiquette et votre annotation. Le comportement de dimensionnement et d'étiquetage est le code du socle vérifié sur App_CloudRun ; le chemin des limites de ressources à travers la configuration partagée est lu à partir du code de ce module.

#### Pour aller plus loin {#explore-further-2}

- **La protection contre l'instance unique.** Définissez `max_instance_count = 2` et validez. Le plan échoue avec le message : *"PhotoPrism uses embedded SQLite and a single writable data volume; max_instance_count must be 1."* — une vérification effectuée dans le propre `validation.tf` de ce module, avant que quoi que ce soit ne change. Remettez la valeur à 1.
- **Réduction à zéro (Scale to zero).** `min_instance_count = 0` est accepté. L'instance est ensuite supprimée environ 15 minutes après la dernière requête, et le visiteur suivant subit un démarrage à froid pendant lequel PhotoPrism réouvre son index SQLite via GCS Fuse. PhotoPrism effectue son indexation lors de l'importation ou du téléversement, au sein des requêtes ; rien n'est donc perdu en réduisant à zéro, si ce n'est cette attente — mais cela n'a pas été mesuré sur ce module.
- **Indexation sous processeur basé sur les requêtes.** Téléversez un lot de photos et observez les journaux (tâche 4) : l'indexation s'exécute pendant que les requêtes de téléversement sont ouvertes. Le fait de savoir si le travail en arrière-plan effectué par PhotoPrism après la fin de la requête est ralenti par la limitation du processeur (CPU throttling) n'a pas été mesuré pour ce guide.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour observer la propre vérification min-versus-max du socle.

#### Points de vigilance {#watch-out-for-2}

- **`max_instance_count` reste 1.** L'index de la bibliothèque est un fichier SQLite unique sur un compartiment (bucket) monté avec GCS Fuse, qui ne gère pas le verrous de fichiers ; une seconde instance constituerait un second rédacteur. `traffic_split` réparti sur deux révisions a le même effet (deux instances, un compartiment), et le plan ne l'arrête pas — lisez-le, ne l'exécutez pas sur une bibliothèque à laquelle vous tenez.
- `container_port` doit rester 2342.
- `memory_limit` en dessous de 512Mi est rejeté par Cloud Run gen2. La description du champ indique que l'éditeur désactive TensorFlow et la conversion RAW lorsque la mémoire est insuffisante ; 2Gio constitue le seuil minimal du module pour les maintenir actifs.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du lab 14 possible.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "2Gi"
min_instance_count  = 1
max_instance_count  = 1
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière crée une révision supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de PhotoPrism et exiger une connexion Google avant même que quiconque ne voie la page de connexion de PhotoPrism.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'all' pour un accès public via Internet (nécessaire pour accéder directement à l'interface Web), 'internal' pour un accès exclusif au VPC, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge (Load Balancer). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918, ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP (par ex., ['group:engineering@example.com']). |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Aucun changement de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/v1/status" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/v1/status` renvoie le code 200. Vérifié sur App_CloudRun (l'ingress, l'egress et IAP font partie du code du socle). PhotoPrism ne stocke rien en dehors de son bucket, donc fermer et rouvrir l'ingress ne fait rien perdre.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé atteint la page de
  connexion de PhotoPrism. Les utilisateurs se connectent alors deux fois : une fois à Google, une fois à PhotoPrism.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran
  de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : activer IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait l'application joignable par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine tout le trafic sortant via le VPC et Cloud NAT.
  Les appels sortants de PhotoPrism (par exemple, les recherches de noms de lieux pour les photos géolocalisées, si
  cette option est activée dans ses paramètres) partent alors de l'adresse NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = autorisation d'appel (invoker) manquante ; la page 404
  propre à PhotoPrism = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du lab 10.
- Avec `ingress_settings = "all"` et sans IAP, le service accorde à `allUsers` le rôle d'invoker :
  tout le monde peut atteindre la page de connexion de PhotoPrism et le point de terminaison non authentifié `/api/v1/status`, et le seul
  rempart entre ces visiteurs et votre photothèque est le mot de passe administrateur. IAP ajoute un contrôle d'identité Google en
  amont ; l'ingress seul n'identifie pas les utilisateurs.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver IAP rétablit la liaison d'invoker public.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair portant un nom d'identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run (par ex., &#123; PHOTOPRISM_LOG_LEVEL = "info" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée non vide de `environment_variables` dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) vers Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet la fin de la réplication globale de Secret Manager. Plage valide : 0 à 300 (par ex., 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (par ex., '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les stratégies d'organisation restreignant l'emplacement) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Définissez ensuite :

```hcl
environment_variables = {
  PHOTOPRISM_LOG_LEVEL = "debug"        # plain configuration PhotoPrism reads
  LAB_PASSWORD         = "not-a-real-secret"   # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { API_KEY = "lab-api-key" }               # existing secret by NAME
service_annotations          = { "lab.example.com/owner" = "platform-team" }  # NOT run.googleapis.com/*
service_labels               = { tier = "frontend" }
secret_propagation_delay     = 45
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Apply (Mise à jour)**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
# Plain vs secret-backed variables on the live revision
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "PHOTOPRISM_LOG_LEVEL|LAB_PASSWORD|API_KEY"
# expect PHOTOPRISM_LOG_LEVEL with a plain value; LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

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
- Remplacez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name)" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le suffixe `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` entraîne l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'affecte pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` ne programme qu'une notification ; rien n'assure la rotation d'une valeur. Cette application n'a pas de base de données, donc `enable_auto_password_rotation` (Lab 12) ne s'applique pas. Le secret du mot de passe administrateur est créé par la configuration partagée et n'est pas modifié par ce groupe.
- `environment_variables` est fusionné **par-dessus** les propres valeurs `PHOTOPRISM_*` du module, de sorte qu'une clé telle que `PHOTOPRISM_DATABASE_DRIVER` ou `PHOTOPRISM_STORAGE_PATH` spécifiée ici remplace ce que le module a défini. Ne touchez pas à ces éléments : ce sont eux qui maintiennent l'index et la bibliothèque sur le bucket monté.
- Vérifié sur App_CloudRun. PhotoPrism se configure presque entièrement via des variables d'environnement `PHOTOPRISM_*`, c'est donc dans ce groupe que se trouvent ses autres options ; vérifiez chaque nom par rapport à la documentation officielle de PhotoPrism.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre ce que ce groupe fait pour une application sans base de données Cloud SQL, apprendre
> ce qu'une importation de sauvegarde fait ici, et conserver une copie de la bibliothèque de PhotoPrism en toute confiance.

**Vous allez :** trouver le planificateur de sauvegarde et le job de sauvegarde de fichiers · lire ce qu'une importation
de sauvegarde fait sur ce site · copier le bucket de la bibliothèque vers une sauvegarde datée.
**Durée :** 15–20 min · **Coût :** faible (une copie du bucket) · **Prérequis / configuration externe :**
aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver. (par ex., '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'importation de sauvegarde unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'importation de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive. (par ex., 'gcs') |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde. (par ex., 'tar') |
| `backup_file` | `"backup.sql"` | **Non** | Nom de fichier de la sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit lui-même l'URI. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

Ce que cela fait ici, d'après le code :

- Le job `db-export` du socle sauvegarde une **base de données Cloud SQL**. Il n'est créé que lorsque le
  socle en trouve une pour cette application, et avec `database_type = "NONE"` (fixé par la
  configuration partagée) il ne recherche aucun moteur. Puisque ce site possède son propre bucket, le
  socle crée le job `$SERVICE-files-export` à la place, et le planificateur
  `$SERVICE-backup-schedule` le lance à `backup_schedule`. Le job copie les fichiers de
  `gcs-$SERVICE-storage` dans `files/storage/` du bucket `gcs-$SERVICE-backups`, tels quels (un
  fichier SQLite n'est pas vérifié). Un site sans dossier sur le disque partagé n'obtient aucun
  archive `backups/backup-<time>.tar.gz`, seulement cette copie. La bibliothèque est alors stockée deux fois ;
  `backup_include_buckets = false` désactive la copie, et avec elle le job.
  `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus
  anciennes que ce nombre de jours, et un site avec seulement des buckets n'en a aucune ; la copie en cours d'exécution dans `files/` n'est jamais
  purgée.
- `enable_backup_import = true` n'est plus refusé au moment du plan (ce qui était le cas avant que la sauvegarde
  de fichiers n'existe). La mise à jour crée le job `$SERVICE-files-import` et l'exécute. Sur un
  site ne comportant que des buckets, il recopie chaque bucket depuis `files/<bucket>/` du bucket de
  sauvegardes vers un nouveau site dont les buckets ne contiennent aucun fichier ; l'étape 1 indique ce qu'il fait sur celui-ci.
- `backup_file` et `backup_format` ne sont lus que par une importation ; sur ce site, qui n'a pas
  d'archive, l'importation n'en a besoin d'aucun. (La variable d'annexe `backup_uri` n'est pas transmise du tout.)

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à configurer : le job de sauvegarde de fichiers et son planning existent dès le profil de base. Ne
soumettez pas `enable_backup_import = true` ici. Avant que la sauvegarde de fichiers n'existe, le plan le refusait
avec `enable_backup_import = true requires database_type to be set to a valid database engine
(not "NONE")`. Désormais, la mise à jour créerait `$SERVICE-files-import` et l'exécuterait. Le job
n'a pas besoin d'archive sur un site ne comportant que des buckets : il recopie chaque bucket depuis `files/<bucket>/`
du bucket de sauvegardes, et ce uniquement lorsqu'aucun des buckets du site ne contient de fichier. Le bucket de ce
site en cours d'exécution contient des fichiers, le job s'arrête donc avec *"ERROR: bucket … already holds files. Files
that are there are never replaced. Nothing has been changed."* (ou, tant qu'aucune sauvegarde n'a encore été exécutée,
avec *"… holds no copy of a bucket of this site, so there is nothing to restore."*) et la
mise à jour échoue.
Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` du
bucket de sauvegardes de l'ancien site dans le nouveau
(`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec
`deploy_application = true` et `enable_backup_import = true` ; consultez *A site that has only buckets*
dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu dans le code du socle ; non exécuté sur PhotoPrism.*

#### Étape 2 — Appliquer {#step-2--apply-5}

Aucune mise à jour n'est nécessaire pour ce lab.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# No database backup job exists for this app; the files backup job and its schedule do
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (no …-db-export job)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Prenez maintenant une copie personnelle de ce qui importe — le bucket de la bibliothèque, qui contient les originaux et l'index SQLite :

```bash
STAMP=$(date -u +%Y%m%d-%H%M)
gcloud storage buckets create "gs://$SERVICE-backup-$STAMP" --project="$PROJECT" --location="$REGION"
gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://$SERVICE-backup-$STAMP/"
gcloud storage ls "gs://$SERVICE-backup-$STAMP/"          # storage/ and originals/
```

Le job de sauvegarde de fichiers fait partie du code du socle (`App_CloudRun/files_backup.tf`) ; sa présence avec
`database_type = "NONE"` relève uniquement du *code* sur PhotoPrism —
lisez les deux commandes de liste ci-dessus plutôt que de vous fier à cette phrase.

#### Pour aller plus loin {#explore-further-5}

- **Une copie cohérente.** La copie ci-dessus est effectuée alors que PhotoPrism est susceptible d'écrire dans son index SQLite,
  le fichier d'index qu'elle contient peut donc se trouver au milieu d'une transaction. Pour obtenir une copie en laquelle vous pouvez avoir confiance, arrêtez d'abord les écritures :
  définissez `min_instance_count = 0`, attendez que le service n'ait plus aucune instance active (aucune requête pendant
  environ 15 minutes), effectuez la copie, puis rétablissez la valeur à 1. Une restauration correspond à la même copie dans l'autre
  sens, également sans aucune instance en cours d'exécution.
- PhotoPrism dispose de sa propre commande de sauvegarde d'index (`photoprism backup`) à l'intérieur du conteneur ; Cloud
  Run ne vous donne aucun shell pour l'exécuter, c'est l'une des raisons pour lesquelles la copie de bucket constitue la sauvegarde pratique
  ici.

#### Points de vigilance {#watch-out-for-5}

- Une restauration par copie de fichiers sous une instance en cours d'exécution peut être écrasée par la prochaine
  écriture de l'application et corrompre l'index SQLite. Arrêtez d'abord les écritures, comme indiqué ci-dessus.
- La suppression du déploiement supprime `gcs-$SERVICE-storage` ainsi que tout son contenu (`force_destroy`).
  Votre bucket de sauvegarde vous appartient et n'est pas supprimé avec lui.

#### Rétablir {#revert-5}

```hcl
enable_backup_import = false
```

Supprimez le bucket de sauvegarde lorsque vous n'en avez plus besoin :
`gcloud storage rm -r "gs://$SERVICE-backup-$STAMP"`.

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire (Binary Authorization) pour le service, observer ce qu'elle fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses composants associés · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une version à travers dev → staging → prod.
**Durée :** 20 min (autorisation binaire) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un jeton d'accès personnel (Personal Access Token, portées `repo`, `admin:repo_hook`) soit un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build. (par ex., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT) pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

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

**Mise à jour**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre locataire (tenant) et le nom de l'application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Règles de sécurité (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy représente un **second chemin de code** : chaque étape possède son propre service et son propre stockage. Pour cette application, cela signifie que chaque étape dispose de **son propre bucket de bibliothèque** et de son propre index SQLite, de sorte que les photos importées dans `dev` n'apparaissent pas dans `prod`.
- Vérifié sur App_CloudRun (relecture de l'autorisation binaire et gardes Cloud Run au moment du plan) ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et relèvent uniquement du *code* pour ce module.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** voir le plan refuser du SQL personnalisé sur une application sans base de données, et comprendre les
> deux paramètres de découverte NFS qui partagent ce groupe.

**Vous allez :** soumettre une configuration SQL personnalisée et lire l'erreur du plan · lire ce que les paramètres de découverte
NFS sélectionoraient si vous activiez le NFS.
**Durée :** 10 à 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS. Ne s'applique pas à PhotoPrism (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL. Ne s'applique pas à PhotoPrism. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin pour les scripts SQL dans GCS. Ne s'applique pas à PhotoPrism. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL en tant qu'utilisateur root. Ne s'applique pas à PhotoPrism. |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`nfs_instance_name` et `nfs_instance_base_name` sont transmis au socle, mais n'ont d'importance
que lorsque `enable_nfs = true` (Lab 11), que ce module laisse désactivé : PhotoPrism conserve sa
bibliothèque et son index dans le bucket de stockage, et non sur NFS. Avec le NFS activé, un `nfs_instance_name`
vide découvre automatiquement le serveur NFS partagé fourni par `Services_GCP` ; un nom épingle une VM spécifique ; et
`nfs_instance_base_name` nomme la VM que le socle crée lui-même uniquement dans un déploiement
autonome sans `Services_GCP`.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-storage"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. La mise à jour échoue au stade du **plan** avec `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# expect nothing: no custom-SQL job was created
```

La protection est du code du socle (`App_CloudRun/validation.tf`) ; le job de SQL personnalisé en lui-même est
vérifié sur Odoo_CloudRun, qui dispose d'une base de données pour l'exécuter.

#### Pour aller plus loin {#explore-further-7}

- Lire le résultat de découverte NFS du socle sans activer NFS pour cette application : lister les VM NFS
  que `Services_GCP` exécute avec `gcloud compute instances list --project="$PROJECT" --filter="name~nfs"`.
  Il s'agit du serveur qu'un `nfs_instance_name` vide sélectionnerait.

#### Points de vigilance {#watch-out-for-7}

- Activer `enable_nfs` ne déplace rien sur NFS : le partage est monté à
  `nfs_mount_path` (`/mnt/nfs`), un chemin dans lequel PhotoPrism n'écrit jamais, tandis que `/photoprism` reste sur
  le bucket.

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer PhotoPrism derrière un équilibreur de charge HTTPS global avec un pare-feu d'applications web,
> un CDN optionnel et un nom d'hôte doté d'un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à
PhotoPrism sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont
bloquées · activer le CDN · pointer `site_url` vers le nouveau nom d'hôte.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de
transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste de noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (ex. : ['photoprism.example.com']) |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. (ex. : true) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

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

# PhotoPrism through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/status"                        # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"              # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le débit, et les deux
URL de sonde renvoient **403**. Vérifié sur App_CloudRun (l'équilibreur de charge, les règles WAF, le basculement du trafic entrant et la protection CDN sont du code du socle).

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `photos.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["photos.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN sur un élément statique : trouvez-en un dans le code source de la page de connexion (`curl -sL "https://$LB_HOST/" | grep -o 'src="[^"]*"' | head`),
  puis répétez `curl -sI "https://$LB_HOST/<that-path>" | grep -i -E "age|cache"` plusieurs fois.
- **L'URL publique.** Une fois Cloud Armor activé, l'URL `run.app` est fermée. Si vous avez défini `site_url`
  dans le Lab 3, elle pointe désormais vers une adresse que personne ne peut ouvrir : définissez `site_url = "https://<LB_HOST>/"`,
  appliquez, et lisez `PHOTOPRISM_SITE_URL` à partir de la révision.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF mettent environ 5 à 10 minutes à se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, utilisez le nom d'hôte de l'équilibreur de charge pour PhotoPrism ; l'URL `run.app`
  renvoie le code 404 du trafic entrant.
- Les règles préconfigurées du WAF inspectent le contenu des requêtes. Les téléchargements de photos volumineuses via l'équilibreur de charge
  n'ont pas été testés pour ce guide ; si un téléchargement est rejeté avec une erreur 403, consultez les journaux de la politique
  avant de supposer que PhotoPrism est en cause.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec l'IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre valeur
`ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un second point de montage GCS Fuse sans perdre le montage `/photoprism`,
> et prouver que la bibliothèque est durable.

**Vous allez :** ajouter un bucket et un point de montage à côté de celui de la bibliothèque · relire les points de montage ·
effectuer une séquence écriture-redémarrage-lecture sur une photo.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un anneau de clés KMS et des clés ; elles n'ont pas été utilisées sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage PhotoPrism est créé automatiquement. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) monté dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers dans le conteneur où le volume NFS est monté (par ex. '/mnt/nfs'). |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes du système de fichiers via GCS Fuse. Le bucket de stockage PhotoPrism est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un anneau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneur dans Artifact Registry. |

Fonctionnement du stockage sur ce module, d'après la lecture du code :

- Le bucket `storage` (`gcs-$SERVICE-storage`, prévention de l'accès public activée) est toujours
  ajouté par la configuration partagée, et les entrées `storage_buckets` y sont **ajoutées**, mises en correspondance
  par `name_suffix`.
- Vos entrées `gcs_volumes` sont ajoutées au propre montage `/photoprism` du module, mis en correspondance par `name`.
  Seule une entrée nommée `storage` le remplace ; n'utilisez donc pas ce nom : avec un autre chemin, PhotoPrism
  démarrerait une nouvelle bibliothèque vide et un index SQLite sur le disque temporaire du conteneur.
- `enable_nfs` reste `false` : rien dans cette application n'écrit dans `nfs_mount_path`. (Sa valeur par défaut était
  `true` jusqu'au 21/09/2026 ; le partage était monté mais inutilisé.)

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "imports", storage_class = "STANDARD" },  # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "imports"
  { name = "imports", bucket_name = "", mount_path = "/mnt/imports", readonly = true },
]
```

#### Étape 2 — Apply {#step-2--apply-9}

Crée `gcs-$SERVICE-imports` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes,
plus le démarrage de PhotoPrism sur la nouvelle instance.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|bucketName|mountPath"
# expect gcs-$SERVICE-storage at /photoprism and gcs-$SERVICE-imports at /mnt/imports
```

**Écriture, redémarrage et lecture sur une photo.** Importez une deuxième photo dans l'interface web et notez son nom de fichier,
puis forcez une nouvelle révision et relisez-la :

```bash
gcloud storage ls -r "gs://gcs-$SERVICE-storage/originals/" | tail -5
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"   # 200 once the new revision is up
```

Reconnectez-vous et ouvrez **Library** (Bibliothèque) : les deux photos doivent toujours y être, avec leurs miniatures — les
fichiers originaux et l'index proviennent du bucket, et non de la révision. La
génération du nom de bucket est du code Foundation vérifié sur
Odoo_CloudRun ; l'écriture-redémarrage-lecture sur ce module
ne faisait pas partie du journal des tests. (La **mise à jour** suivante supprime à nouveau
la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- PhotoPrism ne lit pas `/mnt/imports` de lui-même : son dossier d'importation est
  `PHOTOPRISM_IMPORT_PATH = /photoprism/import`. Pour importer à partir du nouveau bucket, vous pointeriez
  cette variable vers le point de montage (Lab 6) — et une importation déplace ou copie des fichiers, montez-le donc
  en lecture-écriture si vous le faites. Cela n'a pas été testé ici.
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne nommez pas une entrée `gcs_volumes` de nom `storage`.** Cela remplacerait le montage `/photoprism` du module.
- `create_cloud_storage = false` supprime le bucket de stockage, et avec lui la bibliothèque.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  est défini sur true par défaut).
- **SQLite sur GCS Fuse.** L'index est un fichier SQLite stocké sur un objet store sans verrouillage de fichier.
  Le commentaire de la configuration partagée indique lui-même que GCS Fuse "ne peut pas prendre en charge SQLite / l'index media en toute sécurité", et la variante GKE utilise un disque de blocs pour cette raison ; sur Cloud Run, il n'y a pas de stockage par blocs, ce module accepte donc le risque et le limite à une seule instance (Lab 4). Lors d'un déploiement, Cloud Run exécute brièvement l'ancienne et la nouvelle révision en même temps ; évitez d'importer des fichiers pendant qu'une nouvelle révision est en cours de déploiement, et conservez une copie récente (Lab 7).

#### Revenir en arrière {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-imports` et revient au montage de bibliothèque propre au module.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** confirmer depuis le service en cours d'exécution que PhotoPrism ne possède pas de base de données Cloud SQL, et
> observer le plan refuser la rotation du mot de passe.

**Vous allez :** lire les variables de base de données et les points de montage de la révision · soumettre une rotation de mot de passe et
lire l'erreur du plan.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — PhotoPrism n'a pas de base de données SQL ; database_type est fixé à NONE par PhotoPrism_Common. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — PhotoPrism n'a pas de base de données SQL. Transmis à foundation pour des raisons de compatibilité. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données utilise toujours l'ancienne, et cette dernière est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même comportement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie la rotation automatisée des mots de passe de base de données. Non applicable — PhotoPrism n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — PhotoPrism n'a pas de base de données SQL. (par ex. 90) |

Aucun paramètre de ce groupe n'est actif sur ce module. Le moteur est fixé à `NONE` par la configuration
partagée, et c'est la valeur que lit foundation ; `database_type` dans le formulaire n'alimente
que les vérifications au moment du plan de foundation, et le wrapper impose `enable_cloudsql_volume = false`.
La véritable base de données de PhotoPrism est le fichier SQLite situé sous `/photoprism/storage`, que le module
ne gère pas du tout comme une base de données — c'est un fichier présent dans le bucket (Lab 7, Lab 11).

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation = true   # will be refused at plan
```

#### Étape 2 — Apply {#step-2--apply-10}

**Mise à jour**. Le plan échoue avec `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`, et rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0]['env'] if e['name'].startswith(('DB_','PHOTOPRISM_DATABASE'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
gcloud sql instances list --project="$PROJECT" --format="value(name)"   # nothing created for this app
```

Attendu : `PHOTOPRISM_DATABASE_DRIVER = sqlite`, toutes les valeurs de `DB_*` vides ou absentes, et aucun socket Cloud
SQL parmi les volumes — seul le volume GCS Fuse pour `/photoprism`. Une instance Cloud SQL
présente dans la liste appartient à `Services_GCP` ou à une autre application, pas à celle-ci. Le
chemin `database_type = "NONE"` et ses gardes-fous sont vérifiés sur
App_CloudRun.

#### Pour aller plus loin {#explore-further-10}

- Définissez `database_type = "POSTGRES_15"` et examinez le plan : la configuration partagée
  indique toujours `NONE`, ce qui correspond à ce que foundation provisionne, de sorte qu'aucune base de données Cloud SQL n'apparaît pour
  PhotoPrism. La description du champ le mentionne explicitement ("Not referenced" / Non référencé).

#### Points de vigilance {#watch-out-for-10}

- `database_password_length` et les paramètres de rotation n'ont aucun effet ici ; les modifier
  n'apporte ni bien ni mal.
- PhotoPrism peut également utiliser MariaDB, mais ce module ne le configure pas : basculer
  `PHOTOPRISM_DATABASE_DRIVER` vers `environment_variables` sans serveur de base de données ni
  paramètres `PHOTOPRISM_DATABASE_*` correspondants laisserait PhotoPrism dans l'incapacité d'ouvrir son index.

#### Revenir en arrière {#revert-10}

```hcl
enable_auto_password_rotation = false
database_type                 = "NONE"
```

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs Cloud Run uniques et récurrents à côté de PhotoPrism,
> dont un qui lit la bibliothèque depuis le bucket de stockage.

**Vous allez :** ajouter une paire de jobs d'initialisation chaînés · ajouter un job nocturne qui signale la
taille de la bibliothèque via un montage GCS Fuse · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés pendant le déploiement. PhotoPrism ne nécessite aucun job d'init par défaut ; ne fournissez des jobs que pour des tâches de chargement de données personnalisées ou de migration. |
| `cron_jobs` | `[]` | Oui | Tâches récurrentes planifiées déployées en tant que jobs Cloud Run (par exemple, pour des instantanés de collection ou des tâches de maintenance). |

Contrairement aux modules adossés à une base de données, celui-ci ne fournit **aucun** job d'initialisation propre (le commentaire de la
configuration partagée indique : PhotoPrism crée et migre son propre schéma SQLite au démarrage), il n'y
a donc rien à reformuler : tout ce que vous listez constitue l'ensemble complet. Un job peut monter la bibliothèque en
nommant son volume dans `mount_gcs_volumes` (`"storage"`), il est alors monté au même
chemin `/photoprism` que celui utilisé par le service.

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
  name = "library-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /photoprism/originals /photoprism/storage && ls /photoprism"]
  mount_gcs_volumes = ["storage"], cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-library-size` ainsi que le déclencheur
Scheduler, et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-library-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-library-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-library-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"     # sizes of originals/ and storage/
```

Attendu : les deux jobs d'init ont réussi, `lab-second` se terminant après `lab-first` ; le planificateur est
`ENABLED` avec votre cron ; l'exécution manuelle affiche les deux tailles et liste `import`, `originals` et
`storage`. Le chaînage
de jobs et la planification cron sont vérifiés sur Odoo_CloudRun ; le montage du propre volume GCS du module
dans un job relève du *code uniquement* sur ce module.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.

#### Points de vigilance {#watch-out-for-11}

- Maintenez les jobs en **lecture seule** par rapport à `/photoprism`. L'application en cours d'exécution est le seul auteur des modifications de l'index
  (Lab 4) ; un job qui écrit dans `storage/` entre en concurrence avec elle et peut corrompre l'index SQLite. Mieux
  encore, définissez `readonly` sur la copie du montage propre au job si vous avez uniquement besoin de lire.
- Les jobs d'init exécutent des conteneurs simples avec votre commande ; ils n'exécutent pas PhotoPrism. Un job sans
  `image` hérite de l'image de l'application, mais exécute votre `command` à la place du serveur de PhotoPrism.
- Les Cloud Run Jobs nécessitent au moins 1 vCPU / 512Mo ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de PhotoPrism et pourquoi le budget de démarrage est de dix minutes, configurer un
> test de disponibilité qui vous envoie des alertes, et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/api/v1/status` · ajouter une
alerte sur le volume de requêtes.
**Temps :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (la valeur par défaut ici) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. PhotoPrism renvoie 200 sur GET /api/v1/status une fois prêt. Un démarrage à froid exécute toute sa chaîne de migration de base de données (plus de 50 migrations couvrant des années de versions), et sur le stockage Cloud Run adossé à GCS-FUSE, l'écriture dans le journal SQLite de chaque migration sollicite la gestion des écritures hors ordre de gcsfuse, ralentissant l'ensemble de la chaîne au point que l'ancien failure_threshold=10 (~115 s au total) expirait systématiquement lors d'un déploiement réellement neuf — confirmé en direct le 23/07/2026. failure_threshold=60 (~615 s) offre une marge suffisante. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 60 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Utilise GET /api/v1/status (renvoie 200 lorsque le serveur est sain). Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/status", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité. Utilise GET /api/v1/status (renvoie 200 en cas de bonne santé). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service PhotoPrism. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4 default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/v1/status", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/status"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

Les valeurs par défaut : une sonde de démarrage `GET /api/v1/status` démarrant après 15 s, toutes les 10 s, autorisant **60**
échecs (environ dix minutes), et une sonde de vivacité sur le même chemin toutes les 30 s. Le budget de
démarrage est volontairement large. La description du champ elle-même en explique la raison : un PhotoPrism neuf exécute
toute sa chaîne de migration, chaque écriture dans le journal SQLite passe par GCS Fuse, et le précédent
budget de 10 échecs (environ deux minutes) expirait lors d'un déploiement réellement neuf ; il a été porté à
60 après une défaillance en direct le 23/07/2026. Ne le raccourcissez pas.

`startup_probe` et `liveness_probe` sont les variables propres de ce module et ce sont celles qui sont actives : la
configuration partagée les transmet au socle, qui génère les sondes de la révision à partir de celles-ci.
`startup_probe_config` et `health_check_config` (également dans ce groupe) ne sont **pas lues** par le
chemin du socle de ce wrapper — les modifier ne change rien.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification des sondes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de démarrage sur `/api/v1/status` avec `initialDelaySeconds: 15`, `periodSeconds: 5` et
`failureThreshold: 120` (la plateforme effectue des vérifications plus fréquentes dans le même total) ; la sonde de vivacité
indique `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/api/v1/status` ciblant
l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10
est appliqué) ; une règle `$SERVICE-request-volume`. Dans la console, **Monitoring → Uptime checks**
(tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques minutes. Le câblage des sondes,
du test de disponibilité et des alertes est vérifié sur App_CloudRun. Le fait que
`/api/v1/status` réponde 200 sans s'authentifier est ce sur quoi reposent les sondes du module et ce
qu'a validé le déploiement de base ; l'enregistrement de la
variante GKE nomme le même chemin pour sa sonde.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est délibéré — un
  test ciblant un service passant à l'échelle zéro signalera soit qu'il est arrêté pendant qu'il dort, soit le maintiendra actif
  et le facturera silencieusement comme toujours en marche.
- Modifiez `startup_probe_config` ou `health_check_config` et observez l'absence de changement sur la révision —
  ce qui confirme quels champs sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité sur `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, donc
  un test externe échouerait indéfiniment alors que le service est sain.
- `/api/v1/status` prouve que le serveur de PhotoPrism répond, et non que la bibliothèque est intacte. Une
  bibliothèque dont le montage a été supprimé (Lab 11) répond également 200 ; la relecture du Lab 11 constitue le
  véritable contrôle.
- Ne pointez pas les sondes ou le test de disponibilité sur `/` : il répond par une redirection vers la page de connexion
  (307 sur la variante GKE), et non par un code 200.
- Le test de disponibilité d'ici ne modifie pas le profil de coût, car le module maintient déjà une
  instance en cours d'exécution. Sur un module à `min_instance_count = 0`, un test fréquent le
  maintiendrait silencieusement en marche.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/v1/status" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/status"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien en externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si activé (true), les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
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

**Update** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-13}

- Lisez le secret administrateur (`gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT" > /dev/null`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.
- Vérifié sur App_CloudRun (relecture de la configuration d'audit et signalement de VPC-SC comme ignoré dans un projet sans organisation).

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-13}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et en bonne santé) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle relève donc d'une modification de configuration et non d'une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Effectuez une sauvegarde avant des modifications risquées** en copiant le bucket de la bibliothèque (lab 7). Il n'y a pas de base de données Cloud SQL pour cette application ; la sauvegarde planifiée est le job de sauvegarde des fichiers `$SERVICE-files-export`, qui copie le même bucket.

6. **Attention aux quotas régionaux.** Ce service contient une instance par défaut. `min_instance_count = 0` est la méthode officielle pour libérer cette instance (lab 4) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (lab 14) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Démarrage et indexation** — PhotoPrism journalise ses migrations au démarrage et son travail d'indexation lors des imports et des téléversements. Une révision qui ne devient jamais prête indique généralement à quel niveau la chaîne de migration est arrivée avant que la sonde de vivacité (liveness) n'abandonne (lab 14). Une utilisation de la mémoire proche de la limite pendant l'indexation est le signe qu'il faut augmenter `memory_limit` (lab 4).

4. **Piste d'audit** — avec `enable_audit_logging = true` (lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les types de pannes que vous êtes le plus susceptible de rencontrer. Ce sont des diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision de devenir prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (lab 5) — erreur 404 de l'application, erreur 404 de Google (`run.invoker` manquant ou chemin géré par le frontal tel que `/healthz`), ou erreur 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de soupçonner l'application.
- **Le premier déploiement ne devient jamais prêt :** la sonde de vivacité accorde environ dix minutes pour la chaîne de migration de PhotoPrism via GCS Fuse (lab 14). Si les journaux montrent que les migrations sont toujours en cours lorsque le délai a expiré, le budget a été réduit — rétablissez la valeur par défaut.
- **Déconnecté, ou le mot de passe administrateur ne fonctionne pas :** lisez-le depuis Secret Manager (`$ADMIN_SECRET`, tâche 1). Si quelqu'un a modifié le mot de passe à l'intérieur de PhotoPrism, le secret ne correspond plus ; le module ne le relit pas.
- **Conteneur tué pour cause de mémoire insuffisante pendant l'indexation :** augmentez `memory_limit` (lab 4) ; 2Gio est le minimum défini par le module, pas une taille adaptée à une grande bibliothèque.
- **Échec du job d'initialisation :** lisez la liste des exécutions et consultez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
  À l'exception du job de sauvegarde `files-export` du socle (lab 7), le module ne fournit aucun job propre ; par conséquent, tout autre job répertorié est un job que vous avez ajouté (lab 13).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le frontal, ou `/` (une redirection) ; utilisez `/api/v1/status` (lab 14). Aucun test de disponibilité du tout : le service est redimensionné à zéro.
- **Bibliothèque vide après un redémarrage :** lisez les points de montage de la révision (lab 11). Une entrée `gcs_volumes` personnelle nommée `storage` avec un autre chemin remplace le point de montage de la bibliothèque, et PhotoPrism démarre sur une bibliothèque vide stockée sur un disque temporaire.
- **Erreurs d'indexation après un déploiement ou un téléversement en cours de route :** l'index SQLite se trouve sur GCS Fuse sans verrouillage de fichier (lab 11). Restaurez `storage/` à partir de votre dernière copie sans aucune révision en cours d'exécution (lab 7).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour être effectives après l'apply (lab 10).
- **Échec du plan sur IAP, la protection, les bases de données SQL personnalisées ou la rotation des mots de passe :** lisez le message — ces gardes-fous se déclenchent avant toute modification (labs 2, 5, 9, 12).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build défaillant sous Cloud Build → History.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Lorsqu'une protection est activée, toute identité extérieure à `fence_administrators` est bloquée par conception.
- **`Quota exceeded` / erreur 503 sans journaux lors d'un démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services toujours actifs (always-on) ; réduisez la voilure des autres services avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cette action supprime tout ce que le module a créé : le service Cloud Run,
le secret du mot de passe administrateur, les buckets GCS (y compris `gcs-$SERVICE-storage`, **toute
votre bibliothèque — originaux, miniatures et index**), tous les Cloud Run Jobs que vous avez ajoutés, ainsi que les images
Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le registre)
sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Le bucket de sauvegarde daté que vous avez créé | `gcloud storage rm -r "gs://$SERVICE-backup-<stamp>"` |
| Lab 5 | L'écran de consentement / la marque OAuth | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec l'erreur `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** (Supprimer).

---

### Notes spécifiques à PhotoPrism pour les tâches 3 à 6 {#photoprism-specific-notes-for-tasks-36}

- **Mise à niveau de PhotoPrism.** Définissez `application_version` sur un tag amont exact (Lab 3).
  L'image est reconstruite à partir de ce tag et la nouvelle révision migre l'index SQLite dans le
  bucket au démarrage, dans le cadre du même budget de démarrage de dix minutes. Copiez d'abord le bucket (Lab 7) —
  un index migré risque de ne pas s'ouvrir dans une version plus ancienne.
- **Un seul secret, pas de base de données.** Le seul identifiant est le mot de passe administrateur dans Secret Manager ;
  il n'y a pas de base de données Cloud SQL. Tout le reste — l'index, les miniatures, les paramètres et vos
  photos — se trouve dans le bucket.
- **Avant de supprimer,** extrayez la bibliothèque si vous souhaitez la conserver :
  `gcloud storage cp -r "gs://gcs-$SERVICE-storage" ./photoprism-library`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. (par ex., « PhotoPrism Cloud Run : Déployer le gestionnaire de photos PhotoPrism sur Google Cloud Run. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. (par ex., ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Catalogue explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit ce catalogue (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculeurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés correspondent 1:1 aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la VM NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. (par ex., 50) |
| `require_credit_purchases` | voir `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-le sur false pour permettre un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | voir `false` | Oui | Injecte un composant secondaire Cloud SQL Auth Proxy. PhotoPrism n'utilise pas Cloud SQL — cela doit rester à false. |
| `backup_uri` | voir `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier ceci ne change rien ; la variable est conservée pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de **l'IP privée** de l'instance, et non du chemin de socket. |
| `db_user_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | voir `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole non HTTP / de boucle locale (loopback) que la communication de service à service Cloud Run ne peut pas acheminer, par exemple un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | voir `[]` | Oui | Services Cloud Run distincts nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal en tant que `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est de type interne uniquement. |
| `application_database_name` | voir `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les traits d'union sont convertis en traits de soulignement). |
| `application_database_user` | voir `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | voir `""` | Oui | URI d'image pour `prebuilt` (requis dans ce cas — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | voir `"custom"` | Oui | `custom` compile l'application d'exemple avec Cloud Build ; `prebuilt` déploie `container_image` tel quel. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (facultatif `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | voir `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | voir `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | voir `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans authentification) `REDIS_URL`. En l'absence de `redis_host`, l'hôte est la VM NFS (qui exécute Redis). |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins sur le produit du délai d'expiration de la tâche (task timeout) du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | voir `{}` | Oui | ID de secrets Secret Manager pour lesquels le SA de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | voir `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. La modification de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | voir `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | voir `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | voir `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. La modification de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré (inline)** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | voir `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle (Foundation) injecte : tant que cette variable est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois définie, le socle injecte REDIS_AUTH en tant que SECRET plutôt que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | voir `""` | Oui | Hôte Redis explicite (par ex., une IP Memorystore). Memorystore n'est jamais découvert automatiquement. |
| `redis_port` | voir `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | voir `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de PhotoPrism sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Épinglage de `application_version`, définition du nom d'utilisateur administrateur et de l'URL publique du site, et suivi de la nouvelle image et de la nouvelle révision |
| Lab 4 — Runtime et mise à l'échelle | Dimensionnement du processeur et de la mémoire pour l'indexation, découverte des raisons pour lesquelles le module refuse une seconde instance, et conservation de l'instance chaude unique |
| Lab 5 — Ingrédients, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout de la connexion Google devant la propre page de connexion de PhotoPrism |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation d'une variable nommée d'après un identifiant déplacée automatiquement dans Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Observation de ce que copie la sauvegarde planifiée pour une application sans base de données, de ce que fait ici une importation de sauvegarde, et copie vous-même du bucket de la bibliothèque |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la politique associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Observation du plan refusant le SQL personnalisé sur une application sans base de données, et apprentissage du rôle des paramètres de découverte NFS de ce groupe |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placement de PhotoPrism derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé, et pointage de `site_url` vers celui-ci |
| Lab 11 — Cloud Storage et NFS | Ajout d'un bucket et d'un second point de montage GCS Fuse sans perdre le montage `/photoprism`, et preuve qu'une photo importée survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Confirmation que l'application ne possède pas de base de données Cloud SQL et que les paramètres de base de données sont inactifs |
| Lab 13 — Jobs et tâches planifiées | Ajout de votre propre job d'initialisation et d'un job planifié qui rapporte la taille de la bibliothèque depuis le bucket de stockage |
| Lab 14 — Observabilité et santé | Lecture des sondes `/api/v1/status` et explication du budget de démarrage de dix minutes, création d'un test de disponibilité et d'une politique d'alerte personnalisée |
| Lab 23 — VPC Service Controls et journalisation d'audit | Activation d'une journalisation d'audit détaillée et tentative de création d'un périmètre VPC-SC, avec vérification de sa création effective |
