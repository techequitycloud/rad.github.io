---
title: "Kavita sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Kavita sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Kavita_CloudRun.md @ ce7fdd13 sha256:f9529cdd56fe -->

# Kavita sur Cloud Run — Guide de lab {#kavita-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Kavita_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 25 à 35 minutes, dont une grande partie à attendre le build de l'image et le premier déploiement ; chaque lab de fonctionnalité 5 à 30 minutes ; l'ensemble du lab de bout en bout environ 5 à 6 heures.

Kavita est un serveur de lecture open source et auto-hébergé pour les bandes dessinées, les mangas et les ebooks, doté d'un lecteur Web, de collections et du suivi de la progression de lecture par utilisateur. Le module **Kavita on Cloud Run** construit une image wrapper en une seule ligne avec Cloud Build (`FROM jvmilazz0/kavita:<tag>`, le tag provenant de `application_version` ; la valeur par défaut `latest` résout vers la version épinglée `0.9.2`) et l'exécute en tant que service Cloud Run v2 (gen2, 1 vCPU / 1 GiB, processeur basé sur les requêtes) écoutant sur le port **5000**, avec exactement une seule instance (`min_instance_count = max_instance_count = 1`). Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`) : Kavita conserve ses utilisateurs, ses bibliothèques, sa progression de lecture et `appsettings.json` (y compris la clé de signature JWT générée automatiquement) dans une base de données SQLite sous `/kavita/config`, un chemin figé par l'image. Le module monte le bucket `gcs-$SERVICE-storage` exactement à cet emplacement avec **GCS Fuse**, de sorte qu'aucune variable d'environnement n'est nécessaire pour le rediriger. Il s'agit d'un wrapper léger : les éléments spécifiques à Kavita (le Dockerfile du wrapper, le bucket de stockage et son point de montage, ainsi que `DOTNET_gcServer=0`) proviennent de la configuration partagée de l'application Kavita (`Kavita_Common`), et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_CloudRun. Le module crée un secret qui lui est propre : le mot de passe généré du premier administrateur, `admin`.

> **SQLite sur GCS Fuse.** Le stockage réseau ne peut pas fournir le verrouillage de fichiers sur lequel SQLite s'appuie, et `Kavita_Common` indique lui-même que la variante GKE utilise un disque persistant *parce que* GCS Fuse corrompt SQLite. La protection de ce module réside dans le fait qu'il exécute exactement une seule instance (`min_instance_count = max_instance_count = 1`), de sorte qu'il n'y a jamais de second rédacteur sur `kavita.db` et ses fichiers `-wal`/`-shm`. Un test inscription → nouvelle révision → connexion a réussi sur cette disposition (voir *Ce qui a été testé*), mais les analyses de grandes bibliothèques et les longues sessions de lecture n'ont jamais été exercées. Considérez la variante Cloud Run comme adaptée à un usage léger ; la variante GKE place `/kavita/config` sur un disque persistant.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de bibliothèque de Kavita. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris en vous connectant en tant qu'administrateur. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière (rollback). Deux groupes (SQL personnalisé, base de données) n'ont rien à faire car il n'y a pas de base de données ; leurs labs expliquent pourquoi et montrent les sécurités. Le groupe de sauvegarde sauvegarde le bucket de Kavita au lieu d'une base de données.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Kavita avec les valeurs par défaut, se connecter en tant qu'administrateur et identifier chaque ressource créée | 25 à 35 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Kavita sous son propre compte de service au lieu de celui partagé par le tenant | 20 à 25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/description de l'application, épingler `application_version` et tracer la nouvelle image et la révision générées | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, comprendre pourquoi Kavita s'exécute avec exactement une seule instance et étiqueter le service | 20 à 30 min | Faible (l'instance est déjà active en permanence) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant Kavita | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, et comment copier les données de Kavita hors de son bucket | 10 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Kavita, qui n'a pas de base de données SQL | 5 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Kavita, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Relire le point de montage `/kavita/config`, ajouter un bucket de médias monté à côté en tant que dossier de bibliothèque, et prouver que les données survivent à une nouvelle révision | 30 min | Faible (stockage média) | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » de Kavita et les sécurités au moment du plan qui la maintiennent cohérente | 10 min | Non | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui indique la taille du point de montage des données | 25 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes `/api/health` de Kavita, voir quels champs de sonde sont actifs, et ajouter un test de disponibilité et une alerte personnalisée | 20 min | Faible | Aucun |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Kavita depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Expliquer où Kavita conserve ses données sur Cloud Run, où vos bandes dessinées et livres peuvent résider, et ce que protège le paramètre d'instance unique.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même
  au préalable — la plateforme détecte automatiquement s'il existe déjà dans le
  projet cible et, sinon, le provisionne avant ce module (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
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

La tâche 1 ajoute `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** (Catalogue de solutions → Modules RAD) dans la navigation supérieure de la plateforme RAD, ouvrez **Kavita (Cloud Run)** dans la liste **Platform Modules** (Modules de la plateforme) et choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (Déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** (Confirmer)). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme crée le bucket de stockage, builde l'image wrapper avec Cloud Build (`FROM jvmilazz0/kavita:0.9.2` pour le `latest` par défaut) et démarre le service avec le bucket monté sur `/kavita/config`. Il n'y a pas de base de données ni de job d'initialisation ; le seul secret est le mot de passe de l'administrateur. Les premiers déploiements prennent environ **10 à 20 minutes**, la majeure partie étant consacrée au build de l'image.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~kavita" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

La référence avec les valeurs par défaut : 1 vCPU / 1 Gio, processeur basé sur les requêtes, exactement une instance, gen2, trafic public entrant, pas de base de données (`database_type = "NONE"`, `enable_cloudsql_volume = false`), pas de NFS, pas de Redis et deux buckets : `gcs-$SERVICE-storage` (ajouté par la configuration de Kavita et monté sur `/kavita/config`) et `gcs-$SERVICE-backups` (toujours créé par le socle).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez que Kavita répond. Les sondes de démarrage et de vivacité appellent toutes deux `/api/health` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"
   ```

   Attendez-vous à `200`. *La référence du 2026-08-15 est passée avec la configuration par défaut.*

2. Vérifiez ce que le paramétrage de démarrage a fourni à Kavita :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'] in ('DOTNET_gcServer','PORT','DB_HOST')}); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])])"
   ```

   Attendu : `DOTNET_gcServer = 0` (le ramasse-miettes de la station de travail .NET, qui maintient l'utilisation de la mémoire à un niveau bas dans un conteneur unique), un `DB_HOST` vide (il n'y a pas de base de données Cloud SQL), aucun `PORT` (Cloud Run le définit lui-même à partir de `container_port`) et un volume nommé `storage` monté sur `/kavita/config`.

3. Ouvrez `$SERVICE_URL` dans un navigateur. Le module a déjà créé l'administrateur `admin`, de sorte que personne d'autre ne peut revendiquer le serveur. Lisez son mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`), connectez-vous et modifiez-le dans Kavita :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~kavita AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Le lab 5 restreint les personnes autorisées à accéder à l'URL.

4. Examinez les données dans le bucket — il s'agit de l'état du serveur :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/" | head -20
   ```

   Attendez-vous à `kavita.db` avec ses compagnons `kavita.db-wal`, `kavita.db-shm` et `appsettings.json`, ainsi que les répertoires que Kavita crée à côté d'eux. *Un test précédent a trouvé `kavita.db`, `-shm` et `-wal` sur le bucket le 2026-09-10 ; les autres noms correspondent à la disposition de configuration standard de Kavita et n'étaient pas répertoriés dans cet enregistrement.*

Ce que la configuration de référence a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # …-files-export
gcloud secrets list --project="$PROJECT" --filter="name~kavita" --format="value(name.basename())"   # …-admin-password
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Attendez-vous à un job (le job de sauvegarde des fichiers, lab 7), un secret (le mot de passe de l'administrateur) et les deux buckets répertoriés ci-dessus. Kavita n'a pas encore de livres : le lab 11 ajoute un bucket pour les stocker et le monte en tant que dossier de bibliothèque.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le rapport des coûts et exécuter Kavita sous son propre compte de service à moindre privilège dans un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "media" } # lowercase keys/values
dedicated_service_account_id = "kavita-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: kavita-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~kavita-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Kavita still works under the new identity (data bucket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la règle IAM du bucket de stockage pour voir l'attribution par bucket : `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-storage"`. (Le seul secret propre à Kavita est le mot de passe de l'administrateur.)
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération au cours d'une période calme. L'effacement de ce paramètre ramène Kavita vers le compte partagé. La nouvelle identité doit également pouvoir accéder à `gcs-$SERVICE-storage` pour `/kavita/config` ; le socle lui accorde l'accès aux propres buckets de l'application.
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

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la barrière n'y a pas non plus été exercée (elle nécessite des rôles au niveau de l'organisation) ; non relancé sur Kavita.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"kavita"` | **Non** | Identifiant interne pour le service Kavita. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre, 1 à 20 caractères alphanumériques minuscules ou traits d'union. (par ex., « kavita », « kavita-prod ») |
| `application_display_name` | `"Kavita"` | Oui | Nom explicite affiché dans l'interface de la plateforme et la console Cloud Run. (par ex., « Kavita ») |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement. (par ex., « Serveur de BD/manga/e-books Kavita ») |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker de Kavita. Utilisez « latest » pour la version la plus récente ou épinglez une version spécifique. (par ex., « latest », « v1.9.0 ») |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Kavita (lab)"              # free text
description              = "Kavita lab deployment"     # becomes the Cloud Run service description
application_version      = "<an exact jvmilazz0/kavita tag>"   # default "latest" builds 0.9.2
```

**Ce que font les champs Kavita de ce groupe :**

- `application_display_name` est le nom affiché sur la plateforme et sur le tableau de bord de surveillance.
- `description` est transmis à la configuration de l'application Kavita, et le socle l'utilise comme description du service Cloud Run.
- `application_version` est le tag `jvmilazz0/kavita` (Docker Hub) avec lequel l'image wrapper est buildée `FROM`. Il est transmis comme argument de build `KAVITA_VERSION` (et non `APP_VERSION`, que le socle définit lui-même). La valeur `latest` est traduite vers le `0.9.2` épinglé, de sorte que le build par défaut soit reproductible ; toute autre valeur est utilisée telle quelle comme tag. Les tags de Kavita sont de simple versions telles que `0.9.2` — l'exemple `v1.9.0` du formulaire est copié à partir d'un autre module et ne constitue pas un tag de Kavita.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Un changement de version exécute un build **Cloud Build** de l'image wrapper (quelques minutes) et crée une nouvelle révision ; la description met à jour le service sur place. La base de données SQLite et `appsettings.json` se trouvent dans le bucket `/kavita/config`, et non dans le conteneur, de sorte qu'une nouvelle révision les conserve.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# Kavita lab deployment   …/kavita:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Puis connectez-vous via l'URL en tant qu'administrateur de la tâche 2 : cela fonctionne toujours sur la nouvelle révision, car `kavita.db` se trouve dans le bucket. *Version bump, build et nouvelle révision vérifiés sur `App_CloudRun` ; le maintien du compte administrateur lors d'une nouvelle révision forcée a été observé sur Kavita lors d'un test précédent (2026-09-10).*

#### Pour aller plus loin {#explore-further-1}

- Comparez le digest de l'image avant et après : le wrapper n'ajoute rien à l'image amont, le build consiste donc en un réétiquetage (re-tag) vers Artifact Registry suivi d'une nouvelle révision.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; une modification crée un service, des buckets et des secrets flambant neufs, tout en rendant orphelins ou en détruisant les anciens — y compris `gcs-$SERVICE-storage`, qui contient la base de données du serveur.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Un tag qui n'existe pas fait échouer l'étape Cloud Build ; le service conserve sa révision précédente.
- Kavita met à jour le schéma de sa base de données au démarrage d'une version plus récente. Le retour à une ancienne version `application_version` après une mise à jour n'a pas été testé ; copiez le bucket avant de changer de version (lab 7).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Kavita"
description              = "Kavita — self-hosted comics, manga and ebook server (.NET, SQLite)"
application_version      = "latest"
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le conteneur de Kavita, comprendre pourquoi il exécute exactement une instance active (warm), et voir quels changements d'exécution (runtime) placeraient deux rédacteurs (writers) sur ses fichiers SQLite.

**Ce que vous allez faire :** augmenter le CPU, la mémoire et le délai d'attente (timeout) des requêtes · étiqueter et annoter le service · découvrir pourquoi `max_instance_count`, `traffic_split` et la mise à l'échelle à zéro (scale-to-zero) ne sont pas modifiés sur ce module.
**Durée :** 20 à 30 min · **Coût :** faible — la configuration de base maintient déjà une instance active (`min_instance_count = 1`) ; augmenter le CPU et la mémoire accroît son prix · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Kavita. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, « 1000m », « 2000m »). |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Kavita est un serveur .NET léger ; 1Gi est confortable pour de grandes bibliothèques. (ex. '512Mi', '1Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. Définissez sur 1 ou plus pour éviter les démarrages à froid (cold starts) lors du chargement de l'index de Kavita. (ex. 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Pour une instance unique de Kavita, conservez 1 pour garantir la cohérence des données. (ex. 1) Un seul conteneur s'exécute, même avec une valeur plus élevée. |
| `container_port` | `5000` | Oui | Port TCP sur lequel le conteneur Kavita écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. Valeur par défaut : 5000 (HTTP Kavita). (ex. 5000) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant le renvoi d'une erreur 504 (timeout). Plage valide : 0 à 3600 (par exemple, 300). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run (par exemple, &#123; "run.googleapis.com/ingress" = "internal" }). |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource de service Cloud Run (par exemple, &#123; category = "production", tier = "database" }). |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur Kavita dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard, ou 'h2c' pour HTTP/2 en clair (requis pour le gRPC de Kavita). (ex. 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage de la socket Cloud SQL Auth Proxy. Non applicable — Kavita n'utilise pas de base de données Cloud SQL. |

**Pourquoi ces valeurs par défaut ont été choisies.** Kavita est un processus .NET unique ; 1 vCPU / 1 Gio constituent la valeur par défaut du module, et `DOTNET_gcServer=0` maintient le runtime .NET sur son ramasse-miettes (garbage collector) de station de travail, qui est plus petit. `min_instance_count = 1` maintient une instance active, ce qui évite tout démarrage à froid et garantit la longévité de l'instance qui maintient `kavita.db` ouvert (la formulation "chargement de l'index" du champ est reprise d'un autre module). `max_instance_count = 1` est le paramètre le plus important : la base de données est un fichier SQLite situé sur le point de montage GCS Fuse à `/kavita/config`, et GCS Fuse ne peut pas fournir les verrous (locks) de SQLite. Par conséquent, une seconde instance agirait comme un second rédacteur non coordonné sur le même fichier. Le module n'expose pas `cpu_always_allocated`, c'est donc la valeur par défaut du socle qui s'applique : le CPU n'est alloué que pendant le traitement d'une requête. Kavita exécute également des tâches de fond (analyses planifiées de bibliothèques, génération de couvertures) ; avec un CPU basé sur les requêtes, ces tâches sont ralenties entre les requêtes. L'impact réel de ce comportement n'a pas été mesuré.

#### Étape 1 — Configurer {#step-1--configure-2}

Modifiez uniquement les paramètres qui n'ajoutent pas de rédacteur :

```hcl
cpu_limit           = "2000m"
memory_limit        = "2Gi"
timeout_seconds     = 900                    # long requests (large downloads)
service_labels      = { tier = "media" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Une nouvelle révision est créée (les ressources, les étiquettes et les annotations font partie du modèle). Les données présentes dans le bucket ne sont pas modifiées. Durée estimée : 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'true'` (CPU basé sur les requêtes), `execution-environment: gen2`, `timeoutSeconds: 900`, ainsi que votre étiquette et votre annotation. *Vérifié sur `App_CloudRun` ; non réexécuté sur Kavita.*

#### Pour aller plus loin {#explore-further-2}

- **Lisez les paramètres du nombre de rédacteurs sans les modifier.** `traffic_split` acheminerait une partie du trafic depuis une ancienne révision — soit une seconde instance en cours d'exécution sur les mêmes fichiers `/kavita/config`. `max_instance_count = 2` permet à Cloud Run d'en ajouter une sous charge. Ces deux options violent l'hypothèse d'un rédacteur unique sur laquelle repose le module ; aucune d'elles n'a été testée ici.
- `min_instance_count = 0` se réduit à zéro après environ 15 minutes d'inactivité. Les données restent dans le bucket, rien n'est donc perdu, mais la visite suivante subit un démarrage à froid, et le test de disponibilité (uptime check) du lab 14 n'est alors pas créé. *Code uniquement.*
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour voir la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester `5000` : Kavita écoute sur le port 5000 selon sa propre configuration, le module ne définit rien qui puisse modifier ce comportement, et les deux sondes appellent ce port — une valeur différente acheminerait le trafic et les sondes vers un port sur lequel Kavita n'écoute pas. N'ajoutez pas de variable d'environnement `PORT` (lab 6).
- `execution_environment = "gen1"` n'est pas pris en charge pour les volumes GCS Fuse ; conservez `gen2`.
- `cloudsql_volume_mount_path` et `container_protocol` n'ont aucun effet ici (pas de base de données ; Kavita utilise HTTP/1.1 — la mention du "gRPC de Kavita" dans le texte du champ de protocole provient d'un autre module).
- Cloud Run superpose les révisions lors d'un déploiement : pendant un bref instant, l'ancienne et la nouvelle révision peuvent s'exécuter en même temps sur `/kavita/config`. Cette fenêtre est inhérente à chaque mise à jour et faisait partie du test round-55 qui a réussi ; évitez les scans de bibliothèques pendant qu'une mise à jour est en cours de déploiement.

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

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Kavita et exiger une connexion Google avant d'accéder à Kavita.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'all' pour un accès Internet public (nécessaire pour accéder directement à l'interface Web), 'internal' pour un accès VPC uniquement, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge. |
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
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/health` renvoie 200. *Vérifié sur `App_CloudRun` ; non rejoué sur Kavita.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Kavita.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Filets de sécurité, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne soit modifié. C'est voulu : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Kavita accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` fait passer les appels sortants de Kavita (vérifications de mise à jour et recherches de métadonnées éventuelles) par Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic d'entrée interne ; page `Error 404 (Not Found)!!1` de Google = permission invoker manquante ; propre réponse de Kavita = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une connexion en amont de Kavita ; Kavita demande toujours sa propre connexion en aval. Les clients qui ne sont pas un navigateur — les lecteurs OPDS par exemple — ne peuvent pas finaliser une connexion IAP et cessent donc de fonctionner lorsque IAP est activé. *Non testé ici.*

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

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run (ex. : &#123; TZ = "UTC" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet la fin de la réplication globale de Secret Manager. Plage valide : 0 à 300 (ex. : 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (ex. : '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation limitant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non rejoué sur Kavita.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour voir la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification ; rien n'est roté (Kavita n'a pas de mot de passe de base de données à faire pivoter — Lab 12).
- Le module définit une variable qui lui est propre, `DOTNET_gcServer = "0"`. Elle est fusionnée après votre `environment_variables`, de sorte qu'une entrée portant ce nom est écrasée par la valeur du module. Le chemin des données de Kavita est fixé par l'image (`/kavita/config`) et non par une variable d'environnement, donc rien ici ne peut le déplacer hors du bucket.
- **Ne définissez jamais `PORT`.** Cloud Run le définit à partir de `container_port` et rejette une révision qui le définit.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** voir ce que la sauvegarde planifiée du socle copie sur un module sans base de données, et comment effectuer vous-même une copie des données de Kavita.

**Vous allez :** trouver le job de sauvegarde de fichiers et sa planification · voir ce que fait `backup_retention_days`
ici · apprendre ce que fait un import ici · copier le bucket `/kavita/config`.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver (ex. : '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de sauvegarde lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive (ex. : 'gcs'). |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'identifiant de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde (ex. : 'tar'). |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL et ne crée donc aucun job `db-export`. Comme ce site possède son propre bucket, il crée à la place le job
`$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à
`backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-storage` dans `files/storage/` du
bucket de sauvegardes `gcs-$SERVICE-backups`, tels quels (un fichier SQLite n'est pas vérifié) ; un site sans dossier sur le disque partagé n'obtient aucune archive `backups/backup-<time>.tar.gz`, seulement cette copie.
`backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes
que ce nombre de jours, et un site n'ayant que des buckets n'en a aucune ; la copie en cours d'exécution dans `files/` n'est jamais
purgée. `enable_backup_import = true` n'est plus refusé au moment du plan ; la fin de l'étape 3 indique ce
qu'il fait ici. `backup_source` et `backup_format` ne sont lus que par un import, et `backup_uri` n'est
pas transmis du tout au socle par `Kavita_CloudRun/main.tf` (le socle lit
`backup_file`).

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

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant l'existence de la sauvegarde de fichiers,
le plan le refusait (*"enable_backup_import = true requires database_type to be set to a valid
database engine (not "NONE")."*). Désormais, la mise à jour crée le job `$SERVICE-files-import` et l'exécute. Un site sans dossier sur le disque partagé n'ayant pas d'archive, `backup_file` peut rester tel quel :
le job recopie chaque bucket à partir de `files/<bucket>/` du bucket de sauvegardes du site, et ce uniquement lorsqu'aucun des buckets du site ne contient de fichier. Sur ce site en cours d'exécution, dont le bucket contient des fichiers, il s'arrête
avec *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has
been changed."* (ou, tant qu'aucune sauvegarde n'a encore été exécutée, avec *"… holds no copy of a bucket of this site,
so there is nothing to restore."*) et la mise à jour échoue. Pour restaurer, déployez un nouveau site avec
`deploy_application = false`, copiez le dossier `files/` du bucket de sauvegardes de l'ancien site dans le nouveau
(`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec
`deploy_application = true` et `enable_backup_import = true` ; consultez la section *A site that has only buckets* dans
le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle
(`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur Kavita. La configuration "sans base de données"
est validée sur `App_CloudRun`.*

**Protection de vos données de bibliothèque.** Tout ce que Kavita stocke — `kavita.db` avec ses fichiers `-wal` et `-shm`, `appsettings.json` (y compris la clé de signature JWT) ainsi que les couvertures et caches qu'il génère — se trouve sous `/kavita/config`, qui est `gcs-$SERVICE-storage`. Par conséquent, une copie de ce bucket constitue une sauvegarde complète de l'état du serveur. (Vos livres proprement dits résident là où vous les avez montés ; voir le lab 11.) Effectuez une sauvegarde lorsque personne ne lit ni ne lance de scan :

```bash
gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://gcs-$SERVICE-backups/manual-$(date +%Y%m%d)/"
gcloud storage ls "gs://gcs-$SERVICE-backups/"
```

Kavita dispose également de sa propre tâche de sauvegarde de base de données dans ses paramètres de serveur, qui écrit dans son répertoire de configuration — sur ce déploiement, dans le même bucket. *Comportement du produit, non testé ici.* Le lab 13 présente un job planifié qui lit le point de montage.

#### Points de vigilance {#watch-out-for-5}

- `backup_retention_days` ne s'applique qu'aux archives du job de sauvegarde dans `backups/` : une copie que vous placez vous-même dans le bucket de sauvegardes n'est jamais supprimée par lui. Copiez ailleurs pour une conservation à long terme.
- Le bucket de sauvegardes et le bucket de stockage sont tous deux supprimés avec le déploiement (`force_destroy`). Téléchargez une copie avant de tout détruire.
- Une copie effectuée pendant que Kavita écrit peut capturer `kavita.db` et son fichier `-wal` de manière désynchronisée ; effectuez-la lorsque l'application est inactive et copiez toujours les trois fichiers ensemble.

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
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (ex. : 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline managé Google Cloud Deploy. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (groupe 0) mais **non transmis** par `Kavita_CloudRun/main.tf`, de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique quel que soit votre paramétrage ; Binary Authorization est enregistré sur le service mais rien n'est bloqué.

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

Kavita est déjà construit à partir d'un Dockerfile (le wrapper d'une ligne dans la configuration de Kavita), un dépôt contenant ce Dockerfile suffit donc pour que le déclencheur lance le build.

#### Pour aller plus loin {#explore-further-5}

- **Filet de sécurité.** Soumettre `enable_cicd_trigger` sans `enable_cloud_deploy = true` provoque l'échec de la phase de plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services d'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service et ses propres jobs. Le fait que chaque étape dispose de son propre montage de bucket `/kavita/config` sur Kavita n'a pas été testé ; vérifiez les volumes des services de l'étape avant d'y saisir de vraies données.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · découvrir le rôle des deux champs NFS renseignés dans ce groupe.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécuter des scripts SQL personnalisés depuis un bucket GCS. Non applicable à Kavita (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL. Non applicable à Kavita. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin pour les scripts SQL dans GCS. Non applicable à Kavita. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter les scripts SQL en tant qu'utilisateur root. Non applicable à Kavita. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Des scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Kavita n'en a pas — ses données résident dans un fichier SQLite sur le montage `/kavita/config`.

Les deux champs NFS de ce groupe sont associés au lab 11 : `nfs_instance_name` cible une VM de serveur NFS spécifique au lieu de découvrir automatiquement celle de Services_GCP, et `nfs_instance_base_name` nomme une VM NFS intégrée dans un déploiement autonome. Tous deux sont transmis au socle mais ne sont lus que lorsque `enable_nfs = true`, que Kavita laisse désactivé.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement affiche l'échec du plan et le service continue de desservir sa révision actuelle (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → 200). *La protection est assurée par la validation du socle ; l'absence de base de données (« no database ») est validée sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Kavita derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · joindre Kavita sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé requiert un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (par ex., ['kavita.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |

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

# Kavita through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health"            # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le débit, et les deux URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Kavita.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `books.<your-domain>` pointant vers `LB_IP`, puis configurez `application_domains = ["books.<your-domain>"]`. Surveillez le certificat à l'aide de `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Pointez votre navigateur et tout lecteur OPDS vers le nom d'hôte de l'équilibreur de charge une fois que Cloud Armor est actif ; l'URL `run.app` est fermée.
- Les règles OWASP et le bannissement basé sur le débit inspectent chaque requête ; la lecture d'une bande dessinée charge l'image d'une page par requête, de sorte qu'un lecteur rapide génère de nombreuses requêtes. Si des pages ou des appels d'API commencent à renvoyer 403, consultez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée. *Non testé sur Kavita.*
- Le module ne définit aucune politique de cache CDN propre, les valeurs par défaut de Cloud CDN déterminent donc ce qui est mis en cache. Vérifiez les en-têtes ci-dessus avant de vous fier au CDN pour Kavita.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- `image_retention_days`, `max_images_to_retain` et `delete_untagged_images` ne peuvent pas nettoyer
  l'Artifact Registry partagé que Services_GCP possède (voir le tableau).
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

> **Objectif :** relire le montage GCS Fuse qui héberge la base de données de Kavita, ajouter un bucket multimédia en tant que dossier de bibliothèque sans le perdre, et prouver que les données survit à une nouvelle révision.

**Vous allez :** lire le montage `/kavita/config` depuis la révision · ajouter un bucket multimédia et le monter à côté de `/kavita/config` · effectuer une écriture → une nouvelle révision → une relecture.
**Durée :** 30 min · **Coût :** faible (stockage multimédia) · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés et des clés KMS ; elles n'ont pas été exercées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **No** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage de Kavita est créé automatiquement. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) monté dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter comme volumes système de fichiers via GCS Fuse. Le bucket de stockage de Kavita est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |

**Comment Kavita utilise ce groupe.** La configuration de Kavita ajoute le bucket
`gcs-$SERVICE-storage` (via la liste des buckets propre au module, de sorte qu'il existe quoi que vous mettiez dans
`storage_buckets`) et un volume GCS Fuse nommé `storage` monté sur **`/kavita/config`**, le
répertoire où l'image conserve `kavita.db`, `appsettings.json` et les couvertures générées. Le module
ne monte **aucun dossier de médias** : vos bandes dessinées, mangas et e-books ont besoin d'un endroit où résider, et ce lab en ajoute
un.

**Vos entrées `gcs_volumes` sont ajoutées au point de montage `/kavita/config`.** Le socle joint votre
liste et celle du module par `name`. Seule une entrée nommée `storage` remplace le montage du module, donc
n'utilisez pas ce nom : avec un autre chemin, Kavita démarrerait sur le disque vide du conteneur avec une
nouvelle base de données et une nouvelle clé JWT. *À lire dans le code.*

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", versioning_enabled = false },      # a bucket for your books
]
gcs_volumes = [
  # The media bucket; bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/books", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et une nouvelle révision avec les deux volumes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|mountOptions"
# expect gcs-$SERVICE-storage at /kavita/config and gcs-$SERVICE-media at /books
```

Téléchargez un dossier de livre (par exemple un EPUB du domaine public dans un dossier nommé d'après sa série) dans
le bucket media :

```bash
gcloud storage cp -r "<local-book-folder>" "gs://gcs-$SERVICE-media/"
```

Dans Kavita, créez une bibliothèque (de type *Book*) avec le dossier `/books` et lancez un scan ; le livre apparaît.

**Écriture → nouvelle révision → relecture.** Forçage d'une nouvelle révision :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Reconnectez-vous : le compte administrateur, la bibliothèque et le livre scanné doivent toujours être là. (La
**Update** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.) *Montages GCS Fuse
vérifiés sur `Odoo_CloudRun` ; sur Kavita,
un test précédent (10/09/2026) a prouvé que le compte administrateur survit au forçage d'une nouvelle révision — une bibliothèque media
ne faisait pas partie de ce test.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets à l'aide d'une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.
- Réglez le point de montage media sur `readonly = true` si Kavita ne doit jamais modifier vos fichiers. Kavita
  lit les dossiers de la bibliothèque et conserve son propre état sous `/kavita/config` ; le fait qu'une
  fonctionnalité de Kavita écrive ou non dans un dossier de bibliothèque n'a pas été vérifié.
- `enable_nfs = true` monterait le partage NFS partagé sur `nfs_mount_path` (`/mnt/nfs`), que
  Kavita n'utilise pas à moins d'y pointer une bibliothèque. *Non testé.*

#### Points de vigilance {#watch-out-for-8}

- **Ne nommez pas une entrée `gcs_volumes` `storage`** (ci-dessus). Si vous le faisiez, les données seraient en sécurité dans le
  bucket ; la suppression de l'entrée rétablit le montage `/kavita/config` lors de la révision suivante.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut) — y compris vos livres importés. Le bucket `storage` est ajouté par le
  module lui-même et n'est pas affecté.
- Scanner une grande bibliothèque via GCS Fuse est lent, et chaque scan ainsi que chaque page de progression de lecture
  est écrit dans SQLite sur le même type de montage. Les scans volumineux et les longues sessions de lecture
  n'ont pas été testés sur cette disposition.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-media and the books in it
gcs_volumes     = []     # the module's own /kavita/config mount stays
```

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration "sans base de données" du module et les contrôles qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données Cloud SQL ou de proxy · voir le plan refuser la rotation · identifier les champs de ce groupe qui n'ont aucun effet sur ce module.
**Temps :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Kavita n'a pas de base de données SQL ; database_type est fixé à NONE par Kavita_Common. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Kavita n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (par ex. 32) AVERTISSEMENT : modifier ceci sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie la rotation automatisée des mots de passe de base de données. Non applicable — Kavita n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — Kavita n'a pas de base de données SQL. (par ex. 90) |

**Ce qui s'applique ici.** La configuration de Kavita fixe `database_type = "NONE"`, et le
socle récupère le type de base de données à partir de la configuration de l'application et non du formulaire : le
champ `database_type` est transmis mais ignoré, donc le modifier ne provisionne rien (le même
comportement a été constaté sur AdGuardHome_CloudRun lors d'un test précédent). Sans base de données,
le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun job de base de données.
`database_password_length` ne change donc rien (son avertissement décrit une base de données que
ce module ne possède pas), et `rotation_propagation_delay_sec` n'est lu que par la rotation. Le proxy Cloud
SQL est désactivé dans le wrapper lui-même (`enable_cloudsql_volume = false` dans
`Kavita_CloudRun/main.tf`).

#### Étape 1 — Configurer {#step-1--configure-10}

Soumettez ceci et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Elle échoue au plan avec l'erreur *'enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE").'* ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                         # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

Le service embarque `DB_NAME` et `DB_USER` (tous deux le nom du service), `DB_PORT = "0"` et un
champ `DB_HOST` vide : le socle les injecte quel que soit le type de base de données (mesuré sur
AdGuardHome_CloudRun lors d'un test précédent). Kavita ne les lit pas. *`database_type = "NONE"` avec
`enable_cloudsql_volume = false` est prouvé sur `App_CloudRun` ; non réexécuté sur Kavita.*

#### Points de vigilance {#watch-out-for-9}

- La garde lit le champ `database_type` du formulaire. Le définir sur un moteur permettrait à la rotation
  de passer sa vérification au moment du plan alors que le socle ne provisionne toujours pas de base de données ; laissez-le
  sur `NONE`.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents à côté de Kavita.

**Vous allez :** ajouter une paire de jobs d'initialisation enchaînés · ajouter un job nocturne qui monte le
bucket `/kavita/config` et rapporte sa taille · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés lors du déploiement. Kavita ne nécessite pas de job d'initialisation par défaut ; fournissez uniquement des jobs pour le chargement de données personnalisées ou les tâches de migration. |
| `cron_jobs` | `[]` | Oui | Tâches récurrentes planifiées déployées en tant que jobs Cloud Run. (par exemple, pour des instantanés de collections ou des tâches de maintenance). |

Kavita ne possède **pas de job d'initialisation par défaut** (le serveur crée sa base de données au premier démarrage), il n'y a donc rien à redéfinir. Les jobs s'exécutent en tant que Cloud Run Jobs séparés ; ils peuvent monter le même volume `storage` (`mount_gcs_volumes = ["storage"]`), mais ne doivent y accéder en lecture que pendant que le service est en cours d'exécution, car SQLite sur GCS Fuse ne gère pas le verrouillage entre les deux.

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
  command = ["/bin/sh", "-c"], args = ["du -sh /kavita/config && ls -l /kavita/config"]
  mount_gcs_volumes = ["storage"]                         # the module's /kavita/config volume, by name
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-data-size` ainsi que le déclencheur du planificateur (scheduler), et exécute les deux jobs d'initialisation dans l'ordre. Le service lui-même n'est pas modifié. Environ 5 minutes.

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
  --limit=10 --format="value(textPayload)"                       # sizes and the database file
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; le planificateur est `ENABLED` avec votre cron ; l'exécution manuelle journalise la taille du répertoire de configuration et liste `kavita.db`. *Vérifié sur `Odoo_CloudRun`, lab 13, ordre des jobs et planificateur ; non réexécuté sur Kavita.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Transformez la tâche cron en une copie nocturne du bucket de données (lab 7) avec `image = "gcr.io/google.com/cloudsdktool/google-cloud-cli:slim"` et `args = ["gcloud storage cp -r gs://<storage-bucket>/* gs://<backups-bucket>/nightly/"]` (noms de buckets littéraux — Cloud Run ne développe pas `$(VAR)`). *Code uniquement.*

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- `mount_gcs_volumes` nomme un volume issu de la liste des volumes GCS du service. Le volume `storage` du module reste dans cette liste lorsque vous ajoutez le vôtre au lab 11.
- N'écrivez pas dans `/kavita/config` depuis un job pendant que le service est en cours d'exécution.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Kavita `/api/health`, identifier les champs de sonde actifs, puis ajouter un test de disponibilité (uptime check) et votre propre alerte.

**Vous allez :** lire les sondes actives · ajouter un test de disponibilité sur `/api/health` · ajouter une alerte sur le volume de requêtes · voir quels champs de sonde sont inactifs.
**Temps :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) Cloud Run. Kavita expose /api/health une fois entièrement prêt. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Utilise /api/health (l'endpoint de vivacité dédié de Kavita). Ne remplacez pas par /api/health — Kavita s'auto-déclare non prêt lors du chargement de grandes collections, ce qui provoque des redémarrages intempestifs de conteneur. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité. Utilise /api/health (l'endpoint de vivacité dédié de Kavita). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Kavita. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Les sondes actives proviennent de `startup_probe` et `liveness_probe`**, que la configuration de Kavita transmet au socle :

- `startup_probe` — **HTTP** `GET /api/health`, délai initial de 15 s, timeout de 5 s, toutes les 10 s, jusqu'à 10 échecs.
- `liveness_probe` — **HTTP** `GET /api/health`, délai initial de 30 s, timeout de 5 s, toutes les 30 s, 3 échecs.

`startup_probe_config` et `health_check_config` sont déclarés et transmis, mais le socle utilise à la place les sondes de la configuration de l'application. Les modifier n'a donc aucun effet sur la révision. Ignorez la phrase dans la description de `liveness_probe` qui indique *"Ne remplacez pas par /api/health"* — la sonde utilise déjà `/api/health` ; cette phrase a été copiée d'un autre module et le chemin qu'elle contenait a été remplacé.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "kavita-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

`min_instance_count` vaut déjà 1, le test de disponibilité est donc créé (le socle l'ignore sur un service avec mise à l'échelle à zéro).

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour (Update)**. Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte ; la révision reste inchangée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path /api/health on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /api/health 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~kavita-request-volume" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur Kavita.*

#### Pour aller plus loin {#explore-further-9}

- Remplacez `health_check_config.path` par `/nope` et faites un apply : la sonde de vivacité de la révision appelle toujours `/api/health`. C'est le champ inactif, ainsi démontré.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Définir `min_instance_count = 0` (lab 4) supprime le test de disponibilité lors du prochain apply — un test effectué sur un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est inactif pendant qu'il dort, soit le maintient éveillé.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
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

**Mise à jour (Update)** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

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

- Lisez le mot de passe de l'administrateur (tâche 2) ou un secret que vous avez créé (lab 6) et trouvez l'entrée correspondante dans l'explorateur de journaux (Logs Explorer) — les entrées d'accès aux données n'existent que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-12}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

*Vérifié sur `App_CloudRun`, journalisation d'audit et chemin d'exclusion VPC-SC ; non réexécuté sur Kavita.*

#### Rétablir {#revert-13}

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

2. **Mettez à l'échelle (Scale)** en modifiant les valeurs d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Conservez `max_instance_count = 1` (lab 4).

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement. L'image wrapper est re-buildée par Cloud Build et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~kavita" --format="value(name.basename())"   # the administrator's password, plus any you added
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # …-files-export and your jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud storage du -s "gs://gcs-$SERVICE-storage"                                                   # the database and config
   ```

5. **Copiez le bucket de données avant toute modification risquée** (changement de version, modification du stockage, suppression) — le lab 7 présente la commande. Il n'y a pas de job de base de données à relancer.

6. **Surveillez les quotas régionaux.** Un service permanent (always-on) monopolise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout en continuant de consommer `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-data-size\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux (Logs Explorer) :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Recherchez dans les journaux du service `SQLITE`, `database is locked` ou `malformed` — les messages que produirait un problème SQLite sur le point de montage GCS Fuse.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journalisation (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. Une valeur erronée pour `container_port` (qui doit être 5000) ou une sonde de démarrage (startup probe) sur un chemin que l'application ne dessert pas empêche la révision d'être jamais prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans logs de conteneur :** lisez le titre de la page (Lab 5) — la réponse de l'application, la 404 de Google (absence de `run.invoker` ou chemin géré par le front-end tel que `/healthz`), ou la 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Vos comptes et bibliothèques ont disparu et seul `admin` avec le mot de passe généré peut se connecter :** `/kavita/config` n'est pas monté. Vérifiez les montages de volumes de la révision (Tâche 2, étape 2) ; la cause habituelle est une entrée `gcs_volumes` personnelle nommée `storage` avec un autre chemin (Lab 11). Les données sont toujours dans `gcs-$SERVICE-storage`.
- **Révision rejetée mentionnant `PORT` :** une variable d'environnement nommée `PORT` a été ajoutée (Lab 6). Cloud Run la définit lui-même ; supprimez-la.
- **`database is locked` ou `malformed` dans les logs :** deux rédacteurs sur le fichier SQLite — vérifiez `max_instance_count = 1` et qu'aucun `traffic_split` n'est défini (Lab 4). Un grand `kavita.db-wal` en soi est normal (un test antérieur a mesuré la même taille sur un vrai disque).
- **Tout le monde est déconnecté après une modification :** la clé de signature JWT se trouve dans `appsettings.json` sous `/kavita/config` ; si le montage était absent pour une révision, cette révision a généré une nouvelle clé. Restaurez le montage (Lab 11) et reconnectez-vous.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` via le frontal ; utilisez `/api/health` (Lab 14). Aucun test de disponibilité du tout : `min_instance_count` a été abaissé à 0 (Lab 4).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Échec du build ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le log du build en échec sous Cloud Build → History. Un tag `application_version` inexistant provoque cet échec.
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, le bucket de stockage **et la base de données qu'il contient** (`force_destroy`), tout bucket de médias ajouté au Lab 11 **avec vos livres**, le bucket de sauvegardes, les Cloud Run Jobs et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici. Téléchargez d'abord une copie de `gcs-$SERVICE-storage` (ainsi que de votre bucket de médias) si vous souhaitez les conserver.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Remarques spécifiques à Kavita pour les Tâches 3 à 6 {#kavita-specific-notes-for-tasks-36}

- **L'état de votre serveur, c'est le bucket.** `gcs-$SERVICE-storage` est `/kavita/config` : `kavita.db` (utilisateurs, bibliothèques, progression de lecture) avec ses fichiers `-wal`/`-shm`, `appsettings.json` (la clé de signature JWT) et les couvertures générées par Kavita. Une copie de celui-ci constitue une sauvegarde complète du serveur, et la suppression du déploiement le supprime. Les fichiers de livres se trouvent là où vous les avez montés (Lab 11).
- **Un seul rédacteur.** Conservez `max_instance_count = 1` et évitez `traffic_split` ; tous deux ajouteraient une seconde instance écrivant dans le même fichier SQLite via GCS Fuse.
- **Premier accès.** Connectez-vous en tant que `admin` avec le mot de passe généré depuis Secret Manager (sortie `admin_password_secret`) et modifiez-le dans Kavita.
- **Port 5000.** Kavita écoute sur le port 5000 (`container_port = 5000`) ; une variable explicite `PORT` est rejetée par Cloud Run.
- **Mises à niveau.** Modifiez `application_version` (Lab 3) ; le wrapper est recompilé par Cloud Build. Copiez d'abord le bucket.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit. Bon nombre d'entre elles ne sont déclarées que pour refléter le socle : `Kavita_CloudRun/main.tf` ne les transmet pas, donc les modifier n'a aucun effet — ces lignes le signalent. Les alias `db_*_env_var_name` sont transmis, mais sans base de données, ils ne feraient que répéter les valeurs fictives `DB_*` décrites dans le Lab 12.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | Décrit l'objet du module. (par exemple, "Kavita Cloud Run : Déployer le serveur de bandes dessinées/manga/e-books Kavita sur Google Cloud Run.") |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement (par ex. 50). |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **No** (Non) | **Not forwarded by this wrapper — the foundation default applies.** (Non transmis par ce wrapper — la valeur par défaut du socle s'applique.) Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | `false` | Yes | **Non transmis — `Kavita_CloudRun/main.tf` transmet `enable_cloudsql_volume = false` au socle quelle que soit la valeur définie ici.** Injecte un sidecar Cloud SQL Auth Proxy. Kavita n'utilise pas Cloud SQL. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mode d'application de Binary Authorization. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de révisions Cloud Run à conserver. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run en plus de CLOUDRUN_SERVICE_URL standard. Laissez vide pour n'injecter que CLOUDRUN_SERVICE_URL. (par exemple, 'NC_PUBLIC_URL') |
| `additional_containers` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distinct de additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole non HTTP/loopback que le service inter-services Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale. À utiliser pour les architectures de type sidecar telles qu'un service Redis, un worker ou un proxy dédié dont dépend l'application principale. L'URL de chaque service supplémentaire peut être injectée dans l'application principale en tant que variable d'environnement via output_env_var_name. Exemple : [&#123; name = "worker", image = "my-worker:latest", port = 8080, output_env_var_name = "WORKER_URL" }]. |
| `application_database_name` | `"crappdb"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par ex. 'app_db', 'crm_production') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le vrai nom de la base de données du NOM DU SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par ex. 'app_user', 'crm_svc') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent le vrai utilisateur du NOM DU SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `application_description` | see `variables.tf` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme. (par ex. 'API backend pour l'application mobile') |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_build_config` | see `variables.tf` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le référentiel Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `container_image` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** URI complète de l'image de conteneur à déployer sur Cloud Run. Utilisée directement lorsque container_image_source est 'prebuilt', ou comme référence d'image de base lors de la mise en miroir. (par ex. 'us-docker.pkg.dev/cloudrun/container/hello', 'nginx:latest') |
| `container_image_source` | `"custom"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Détermine comment l'image de conteneur est obtenue. Utilisez 'prebuilt' pour déployer directement une URI d'image existante, ou 'custom' pour compiler l'image à partir des sources à l'aide de Cloud Build. (par ex. 'prebuilt' ou 'custom') |
| `container_resources` | see `variables.tf` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Limites de ressources CPU et mémoire pour le conteneur. cpu_limit accepte les millicores (par ex. '1000m' = 1 vCPU). memory_limit accepte les Mi ou Gi (par ex. '512Mi', '2Gi'). Les demandes (requests) sont facultatives et prennent par défaut les valeurs des limites. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi" }. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Permet l'installation des plugins MySQL répertoriés dans mysql_plugins une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de MySQL (par ex. 'MYSQL', 'MYSQL_8_4'). N'est pas référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (vérifie que database_type est une variante de MySQL lorsqu'il est défini sur true). L'installation des plugins est injectée depuis la configuration du module d'application lorsque ce module de socle est appelé par un wrapper ; définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet. |
| `enable_postgres_extensions` | `false` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Permet l'installation des extensions PostgreSQL répertoriées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de PostgreSQL (par ex. 'POSTGRES', 'POSTGRES_17'). N'est pas référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (vérifie que database_type est une variante de PostgreSQL lorsqu'il est défini sur true). La liste des extensions et l'indicateur d'activation sont injectés à partir de la configuration du module d'application lorsque ce module de socle est appelé par un wrapper tel que Django_CloudRun ; définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet. |
| `enable_redis` | `false` | Yes | **Non transmis — `Kavita_CloudRun/main.tf` transmet `enable_redis = false` au socle quelle que soit la valeur de ce paramètre.** Kavita n'utilise pas Redis. |
| `job_execution_wait_timeout` | `900` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`, afin qu'un job bloqué fasse échouer rapidement l'apply au lieu de stagner jusqu'au timeout externe du build. Réglez cette valeur au moins sur le temps de timeout de la tâche du propre job multiplié par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation réécrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome. |
| `mysql_plugins` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant de les activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Requis lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom du volume Kubernetes / Cloud Run utilisé pour le montage NFS. À surcharger lorsqu'un déploiement nécessite un second partage NFS avec un nom de volume distinct (par ex. 'nfs-data-volume', 'nfs-media-volume'). |
| `postgres_extensions` | `[]` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Surcharge pour le CIDR du sous-réseau primaire VPC intégré. Lorsqu'il est vide (par défaut), le socle dérive un /24 unique par déploiement à partir de l'identifiant de déploiement aléatoire. Définissez cette valeur sur la valeur précédemment appliquée (par ex. '10.200.0.0/24') sur les déploiements existants pour éviter le remplacement de ressources. |
| `redis_auth` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH), définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. Définir une valeur MODIFIE également ce que le Socle injecte : tant que cette valeur est vide, le Socle injecte REDIS_URL (redis://hote:port) ; dès qu'elle est définie, le Socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est à true. Laissez vide pour utiliser par défaut l'adresse IP du serveur NFS (par ex. '10.0.0.5', 'redis.internal.example.com'). |
| `redis_port` | `"6379"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Port TCP du serveur Redis injecté en tant que variable d'environnement REDIS_PORT. Utilisé uniquement lorsque enable_redis est à true (par ex. '6379'). |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de base pour l'instance Cloud SQL intégrée créée lorsqu'aucune instance existante n'est trouvée. L'identifiant de déploiement est ajouté à la fin pour garantir l'unicité entre les déploiements (par ex. 'app-sql'). |
| `sql_instance_name` | `""` | **No** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'une instance Cloud SQL existante à utiliser. Lorsqu'il est défini, le déploiement cible directement cette instance au lieu d'en découvrir une automatiquement. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP ou utiliser l'instance intégrée créée par ce déploiement. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement & Isolation | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez Kavita sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Application Identity | Renommez le nom d'affichage et la description de l'application, épinglez `application_version` et tracez la nouvelle image et révision générées |
| Lab 4 — Runtime & Dimensionnement | Dimensionnez le processeur et la mémoire, comprenez pourquoi Kavita exécute exactement un réplica, et étiquetez le service |
| Lab 5 — Ingrès, VPC & IAP | Contrôlez qui peut accéder à l'URL `run.app` et ajoutez la connexion Google en amont de Kavita |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde & Maintenance | Découvrez ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, et comment extraire les données de Kavita de son bucket |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée & SQL | Découvrez pourquoi les scripts SQL personnalisés sont refusés sur Kavita, qui ne possède pas de base de données SQL |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placer Kavita derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Lire le montage `/kavita/config`, ajouter un bucket de médias monté à côté en tant que dossier de bibliothèque, et prouver que les données survivent à une nouvelle révision |
| Lab 12 — Database Backend | Comprendre la configuration « sans base de données » de Kavita et les gardes au moment du plan qui garantissent sa cohérence |
| Lab 13 — Jobs & Scheduled Tasks | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui rapporte la taille du montage de données |
| Lab 14 — Observability & Health | Lire les sondes `/api/health` de Kavita, voir quels champs de sonde sont live, et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 23 — VPC Service Controls et journaux d'audit | Activer la journalisation détaillée des audits et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé |
