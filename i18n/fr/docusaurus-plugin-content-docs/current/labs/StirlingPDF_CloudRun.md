---
title: "Stirling-PDF sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Stirling-PDF sur Cloud Run dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/StirlingPDF_CloudRun.md @ ce7fdd13 sha256:88f00b6ae3fa -->

# StirlingPDF sur Cloud Run — Guide de lab {#stirlingpdf-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/StirlingPDF_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (Tâches 1 à 2) environ 20 à 30 minutes, dont la majeure partie passée à attendre le premier déploiement ; chaque lab de fonctionnalité 5 à 40 minutes ; l'ensemble des labs de bout en bout environ 5 à 6 heures.

Stirling-PDF est une boîte à outils web auto-hébergée pour le traitement des PDF — fusion, découpage, conversion, OCR, compression, filigrane, signature, charcutage et des dizaines d'autres opérations — exécutée sur votre propre infrastructure, de sorte que les documents ne transitent jamais vers un service tiers. Le module **Stirling-PDF on Cloud Run** déploie l'image officielle préconstruite `stirlingtools/stirling-pdf` (tag = `application_version`, par défaut `latest`), mise en miroir dans Artifact Registry, en tant que service Cloud Run v2 (gen2) à l'écoute sur le port **8080**. Il est **sans état (stateless)** : il n'y a pas de base de données Cloud SQL (`database_type = "NONE"`), pas de proxy Cloud SQL, pas de secret, pas de bucket d'application, pas de partage NFS, pas de Redis et pas de job d'initialisation. Chaque requête est traitée dans le conteneur et le résultat est renvoyé. Les éléments spécifiques à Stirling-PDF proviennent de la configuration partagée de l'application Stirling-PDF (`StirlingPDF_Common`) : l'image, le port, les sondes `/api/v1/info/status`, et deux variables d'environnement ajoutées par le wrapper — `SECURITY_ENABLELOGIN` (depuis `enable_login`, par défaut `false`, donc **toute personne pouvant accéder à l'URL peut utiliser la boîte à outils**) et `SYSTEM_DEFAULTLOCALE` (depuis `default_locale`). Tout le reste — réseau, jobs, sécurité et surveillance — provient du socle App_CloudRun.

**Le plancher du nombre d'instances est fixé à zéro.** Le wrapper code en dur `min_instance_count = 0` (`stirlingpdf.tf`), et la variable `min_instance_count` est un champ masqué du Groupe 0 qui n'est jamais lu. Le service repousse toujours sa mise à l'échelle (scale) à zéro en cas d'inactivité, subit un démarrage à froid (cold start) de la JVM sur la première requête qui suit, et — étant donné que le socle ne crée un test de disponibilité que pour un service disposant d'une instance chaude — ne peut jamais obtenir de test de disponibilité (Lab 14).

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités PDF de Stirling-PDF. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris une vraie opération PDF via l'API. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers configuration → apply → vérification → exploration → retour arrière. Trois groupes (sauvegarde, SQL personnalisé, base de données) n'ont rien à faire car il n'y a pas de base de données ; leurs labs expliquent pourquoi — et que, sur ce module, les refus habituels du socle au moment du plan ne se déclenchent **pas**.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer Stirling-PDF avec les valeurs par défaut, exécuter une opération PDF via son API et trouver chaque ressource créée | 20–30 min | Baseline | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Stirling-PDF sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Clôture (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Fixer (pin) `application_version`, tracer l'image mise en miroir et la nouvelle révision qu'elle produit, et basculer la locale de l'UI et la connexion intégrée | 15–20 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur/la mémoire et le délai d'expiration des requêtes pour les documents volumineux, comprendre pourquoi les démarrages à froid ne peuvent pas être supprimés ici, et répartir le trafic entre les révisions | 25–35 min | Faible (instances plus grandes pendant l'activité) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL ouverte `run.app` et placer la connexion Google en amont de Stirling-PDF | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir pourquoi la sauvegarde de la base de données n'a rien à sauvegarder ici, constater que le paramètre de rétention n'a aucun effet, et voir qu'une requête d'importation est ignorée silencieusement | 10 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Voir que les scripts SQL personnalisés nécessitent une base de données et que, sur ce module, ils sont ignorés silencieusement plutôt que refusés | 5 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Placer le service derrière un équilibreur de charge HTTPS global, un WAF Cloud Armor et un CDN, et observer le blocage d'une sonde XSS | 30-40 min | **Oui** (équilibreur de charge, règle) | Aucun (domaine personnalisé optionnel : nécessite un DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse pour les fichiers d'entrée/sortie, et comprendre pourquoi Stirling-PDF n'a pas besoin de stockage en lui-même | 20–25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » de Stirling-PDF et les champs de base de données qui n'ont aucun effet ici | 10 min | Non | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation et un job planifié qui appelle l'endpoint de statut de Stirling-PDF | 20–25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de Stirling-PDF, ajouter une politique d'alerte personnalisée et comprendre pourquoi aucun test de disponibilité n'est créé | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte, et pourquoi Stirling-PDF les ignore | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Stirling-PDF depuis la plateforme RAD, prouver qu'il traite un PDF et localiser chaque ressource qu'il provisionne.
- Décider comment protéger une instance ouverte à tous par défaut (IAP, trafic entrant, Cloud Armor, authentification intégrée).
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail, ainsi que n'importe quel petit fichier PDF (la tâche 2 en utilise un nommé `sample.pdf`).

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le service porte le nom du déploiement : `service_name = application_name + tenant_id + an
8-character hash` (par exemple `stirlingpdfdemo1a2b3c4d`). La tâche 1 le détecte sous le nom de `$SERVICE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Stirling-PDF (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Configurez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Vérifiez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, comme la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme copie l'image `stirlingtools/stirling-pdf:<application_version>` dans le dépôt Artifact Registry partagé (`enable_image_mirroring = true`), puis crée le service Cloud Run. Il n'y a pas de base de données, de bucket d'application ou de secret à provisionner, si bien qu'un déploiement dans un projet où `Services_GCP` existe déjà se résume pour l'essentiel à la copie d'image et au premier réplica. Le temps de déploiement n'a été enregistré par aucun run de référence ; prévoyez 10 à 20 minutes, voire plus si `Services_GCP` doit être provisionné au préalable.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~stirlingpdf" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

Le run de référence avec les valeurs par défaut : 1 vCPU / 2 GiB (`cpu_limit`, `memory_limit` — le plancher de 2 GiB est destiné à la JVM et à LibreOffice), mise à l'échelle à zéro (fixée par le module), jusqu'à trois instances (`max_instance_count = 3`), facturation du processeur basée sur les requêtes (`cpu_always_allocated = false`), délai d'attente des requêtes de 60 secondes, trafic entrant public (`ingress_settings = "all"`) avec liaison d'appelant `allUsers`, authentification désactivée, et aucun service Redis, NFS ou Cloud SQL. Le socle crée toujours un bucket de sauvegardes, `gcs-$SERVICE-backups`, dans lequel rien n'écrit sur ce module (Lab 7).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond sur le chemin utilisé par ses sondes :

   ```bash
   curl -s -w "\nHTTP %{http_code}\n" "$SERVICE_URL/api/v1/info/status"   # expect HTTP 200
   ```

   La première requête après une période d'inactivité démarre une nouvelle instance, ce qui peut prendre sensiblement plus de temps que les suivantes (la JVM doit démarrer). La sonde de démarrage (startup) autorise `10 + 6 × 10` secondes — environ 70 secondes — pour cela.

2. Prouvez que la boîte à outils fonctionne, et pas seulement le serveur web. Faites pivoter un PDF via l'API (la même opération que celle utilisée comme témoin lors de la session du 2026-09-10) :

   ```bash
   curl -s -o rotated.pdf -w "HTTP %{http_code}\n" \
     -F "fileInput=@sample.pdf" -F "angle=90" "$SERVICE_URL/api/v1/general/rotate-pdf"
   head -c 5 rotated.pdf; echo          # expect %PDF-
   ```

   Un en-tête `%PDF-` prouve que la requête a atteint Stirling-PDF et qu'un vrai PDF a été renvoyé. Les noms des champs de formulaire (`fileInput`, `angle`) relèvent de l'API de Stirling-PDF et non du module ; ce document mentionne les endpoints appelés mais pas les champs exacts, donc si votre version les rejette, ouvrez `$SERVICE_URL/swagger-ui/index.html` (la documentation de l'API de Stirling-PDF, si votre version la sert) et lisez les paramètres de l'opération.

3. Ouvrez `$SERVICE_URL` dans un navigateur. Avec `enable_login = false`, il n'y a pas de connexion requise : la liste des outils apparaît immédiatement. Choisissez **Merge**,uploadez deux PDF et téléchargez le résultat. **Toute personne possédant l'URL peut faire de même** — décidez de la méthode de protection (Lab 5 pour IAP et le trafic entrant, Lab 10 pour Cloud Armor, Lab 3 pour l'authentification intégrée) avant de l'utiliser avec de vrais documents.

4. Vérifiez ce que le module a communiqué à Stirling-PDF :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" \
     | grep -A1 -E "SECURITY_ENABLELOGIN|SYSTEM_DEFAULTLOCALE|APP_VERSION"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.spec.containers[0].image)"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

   Attendu : `SECURITY_ENABLELOGIN = false`, `SYSTEM_DEFAULTLOCALE = en-US`, `APP_VERSION =
   latest` ; une image dans l'Artifact Registry du projet se terminant par `/stirlingpdf:latest` (ou son condensé/digest), et non sur Docker Hub ; et uniquement `gcs-$SERVICE-backups`. Le socle injecte également `DB_NAME`, `DB_USER`, `DB_HOST` et des espaces réservés similaires — Stirling-PDF n'en lit aucun.

*Le déploiement par défaut servant le trafic est le run de référence du 2026-08-18 ; la révision à 1 vCPU / 2 GiB et les opérations PDFBox et LibreOffice proviennent de la session du 2026-09-10. Le chemin d'accès avec l'image mise en miroir a été vérifié sur Homepage_CloudRun (run représentatif du 2026-11-18). La commande `curl -F` ci-dessus permet de répéter cette vérification ; son affichage ici correspond au résultat attendu et non à un résultat enregistré.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Stirling-PDF sous sa propre identité de compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires des alertes de surveillance. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par exemple, &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                       # alerts + project access
resource_labels              = { environment = "lab", team = "docs" } # lowercase keys/values
dedicated_service_account_id = "stirlingpdf-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

Un compte dédié convient bien à Stirling-PDF : il traite les fichiers importés par quiconque y accède et ne nécessite aucun accès à l'échelle du projet — pas de base de données, pas de secrets, pas de buckets propres.

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouveaux attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et des règles d'alerte, à des modifications d'étiquettes sur les ressources existantes ainsi qu'à une **nouvelle révision** (le compte de service fait partie du template de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: stirlingpdf-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~stirlingpdf-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed (the backups bucket is the one bucket this module has)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Stirling-PDF still serves under the new identity
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info/status"   # expect 200
```

*Vérifié sur `Odoo_CloudRun`, Groupe 2 ; non rejoué sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet pour tous les secrets des applications du tenant ; le compte dédié est limité aux ressources propres de cette application. Stirling-PDF n'a pas de secrets, le gain est donc qu'un processus Stirling-PDF compromis ne peut pas lire ceux des autres.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réoriente le service et tous les jobs ; effectuez cette opération pendant une période creuse. La vider ramène Stirling-PDF sur le compte partagé.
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

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** épingler la version de Stirling-PDF, suivre un changement de version jusqu'à une image mise en miroir et une nouvelle révision, et modifier les deux paramètres de Stirling-PDF exposés par le module.

**Vous allez :** épingler `application_version` et observer la copie de l'image ainsi que le déploiement de la révision · changer la langue par défaut de l'interface · activer la connexion intégrée de Stirling-PDF et comprendre ce qu'elle ne persiste pas · confirmer quel nom ne doit jamais changer.
**Temps :** 15–20 min · **Coût :** aucun · **Prérequis / configuration externe :** un tag de version de Stirling-PDF provenant du dépôt `stirlingtools/stirling-pdf` sur Docker Hub.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"stirlingpdf"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (par ex., 'stirlingpdf') |
| `application_version` | `"latest"` | Oui | Tag de l'image Stirling-PDF appliqué au conteneur et utilisé pour le suivi du déploiement. (par ex., 'latest', '0.30.0') |
| `enable_login` | `false` | Oui | Active l'authentification intégrée de Stirling-PDF (SECURITY_ENABLELOGIN). Par défaut à false pour une instance ouverte ; activez-la et placez-la derrière IAP/Cloud Armor pour un déploiement privé. |
| `default_locale` | `"en-US"` | Oui | Param régional de l'interface par défaut pour Stirling-PDF (SYSTEM_DEFAULTLOCALE). (par ex., 'en-US', 'de-DE') |

`application_name` nomme le service, l'image et chaque ressource propre à l'application. `application_version` est le tag d'image que le socle copie depuis Docker Hub et qui devient également `APP_VERSION` dans le conteneur. `enable_login` devient `SECURITY_ENABLELOGIN` et `default_locale` devient `SYSTEM_DEFAULTLOCALE` (`stirlingpdf.tf`) ; toutes deux sont de simples variables d'environnement que Stirling-PDF lit au démarrage. Il n'y a pas de champs de nom d'affichage ou de description sur ce formulaire : les variables masquées `display_name`, `description`, `application_display_name` et `application_description` ne sont pas transmises au socle, de sorte que le service ne porte aucune description.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<a-release-tag>"   # e.g. a tag listed for stirlingtools/stirling-pdf; replaces "latest"
default_locale      = "de-DE"             # the module's own example
enable_login        = true                # Stirling-PDF's built-in sign-in
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update** avec le mode avancé. Le changement de version copie le nouveau tag dans Artifact Registry et crée une nouvelle révision ; les deux variables d'environnement font partie de la même révision. Rien n'est détruit. Environ 3 à 6 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"      # expect …/stirlingpdf:<a-release-tag> (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" \
  | grep -A1 -E "APP_VERSION|SECURITY_ENABLELOGIN|SYSTEM_DEFAULTLOCALE"
# expect <a-release-tag>, "true", de-DE

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Ouvrez `$SERVICE_URL` dans une fenêtre de navigation privée : au lieu de la liste des outils, vous devriez maintenant obtenir la page de connexion de Stirling-PDF, en allemand. Le module ne définit aucun nom d'utilisateur ni mot de passe initial — la première connexion utilise le compte initial propre à Stirling-PDF, que sa documentation décrit (et qu'il vous demande de changer). *La copie d'image et le déploiement de la révision lors d'un changement de version ont été vérifiés sur Homepage_CloudRun (exécution représentative du 18-11-2026) ; `enable_login = true` et `default_locale` n'ont pas été exécutés sur Stirling-PDF — ce que la page de connexion affiche relève du comportement de Stirling-PDF, et non d'une observation de ce guide.*

#### Pour aller plus loin {#explore-further-1}

- Définissez à nouveau `application_version = "latest"` et effectuez un nouvel apply : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute à partir du tag. Lisez plutôt le **digest** de l'image à partir de la révision (`gcloud run revisions describe <rev> --region="$REGION" --format="value(status.imageDigest)"`).
- Effectuez un nouvel apply avec la *même* version : aucune nouvelle copie ni révision n'est créée.

#### Points de vigilance {#watch-out-for-1}

- **La connexion intégrée ne survit pas au conteneur.** Le module ne fournit aucun stockage persistant à Stirling-PDF (pas de bucket, pas de NFS, pas de base de données), et le service monte à zéro. Par conséquent, tout ce que Stirling-PDF écrit à l'intérieur du conteneur — y compris, selon sa documentation, les comptes utilisateurs et les paramètres associés à sa connexion — disparaît lorsque l'instance est remplacée. Attendez-vous à ce que les modifications de mot de passe et les utilisateurs ajoutés disparaissent après une période d'inactivité ou un **Update**. *Non mesuré sur ce module.* Pour un déploiement privé qui ne dépend pas de l'état interne du conteneur, utilisez IAP (Lab 5).
- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Ces deux éléments sont intégrés dans chaque nom de ressource ; une modification crée un tout nouveau service à côté de l'ancien.
- `latest` peut passer à une nouvelle version majeure lors de n'importe quelle copie d'image ; épinglez un tag que vous avez testé.

#### Rétablir {#revert-1}

```hcl
application_version = "latest"   # or keep your pinned tag
default_locale      = "en-US"
enable_login        = false
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Stirling-PDF pour des conversions lourdes et des fichiers volumineux, comprendre pourquoi ses démarrages à froid ne peuvent pas être supprimés sur ce module, et effectuer un déploiement en toute sécurité avec répartition du trafic.

**Vous allez :** augmenter le processeur/la mémoire ainsi que le délai d'expiration des requêtes · augmenter le plafond d'instances · étiqueter et répartir le trafic entre les révisions · voir quels champs d'exécution sont dynamiques et lesquels sont figés.
**Temps :** 25–35 min · **Coût :** faible — les instances plus grandes ne sont facturées que lorsqu'elles servent des requêtes (processeur basé sur les requêtes), car le module ne conserve aucune instance chaude · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur StirlingPDF. |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine la manière dont l'image de conteneur est sourcée. Utilisez 'prebuilt' pour déployer directement l'image officielle de StirlingPDF, ou 'custom' pour compiler une image modifiée à partir du code source. (par ex., 'prebuilt' ou 'custom') |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image StirlingPDF par défaut. À surcharger lors du déploiement d'une image personnalisée ou mise en miroir. (par exemple, 'us-docker.pkg.dev/my-project/my-repo/stirlingpdf:latest') |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur. Cloud Run Gen2 avec un CPU toujours actif nécessite au moins 1 CPU ; augmentez pour un trafic plus important. (ex. : '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Stirling-PDF exécute une machine virtuelle Java (JVM) ainsi que LibreOffice pour les conversions et nécessite un plancher de 2Gi ; augmentez cette valeur pour les charges de travail lourdes de conversion ou d'OCR. (par exemple, '2Gi', '4Gi') |
| `cpu_always_allocated` | `false` | Oui | Lorsque défini sur true, le processeur est alloué en tout temps (cpu_idle=false, facturation basée sur les instances). Défini par défaut sur false (facturation basée sur les requêtes) : Stirling-PDF est un proxy de recherche sans état (stateless) sans travail d'arrière-plan en cours d'exécution, le processeur n'est donc nécessaire que pendant le traitement d'une requête. |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `60` | Yes | Durée maximale en secondes autorisée par Cloud Run pour qu'une seule requête se termine avant de renvoyer un délai d'attente (timeout) 504. Plage valide : 0 à 3 600. (ex. : 60) |
| `max_instance_count` | `3` | Yes | Nombre maximal d'instances Cloud Run à monter en charge. Agit comme un plafond de coûts et limite la capacité de recherche concurrente. (par ex., 3, 10) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers pour la socket Unix de Cloud SQL Auth Proxy. Non utilisé par Stirling-PDF. |

`min_instance_count` ne fait pas partie de ce groupe : le wrapper le fixe à `0` (`stirlingpdf.tf`), et la variable cachée portant ce nom n'est jamais lue. `container_image` est actif — une valeur non vide remplace `stirlingtools/stirling-pdf` (le socle ajoute toujours `application_version` en tant que tag si vous n'en fournissez aucun). Conservez `container_image_source = "prebuilt"` : il n'y a pas de Dockerfile dans la configuration partagée de Stirling-PDF, `custom` n'a donc rien à builder et la vérification du socle fait échouer le plan. `cloudsql_volume_mount_path` est transmis mais inutilisé, puisqu'il n'y a pas de base de données.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit          = "2000m"   # 2 vCPU: OCR and conversions are CPU-bound
memory_limit       = "4Gi"     # above the 2 GiB floor for the JVM + LibreOffice
timeout_seconds    = 600       # long OCR / conversions of large files instead of a 504 at 60 s
max_instance_count = 5         # more concurrent users; each instance is independent
service_labels      = { tier = "docs" }
service_annotations = { "lab/owner" = "<your-email>" }
```

Laissez `cpu_always_allocated = false`. Stirling-PDF effectue son travail au sein d'une requête et ne possède aucune boucle d'arrière-plan (la description de ce champ par le module lui-même le qualifie de « proxy de recherche » — cette formulation est copiée d'un autre module, mais la conclusion reste valable).

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `maxScale: '5'`, `timeoutSeconds: 600`, votre label et annotation, et **aucun `minScale` supérieur à 0** — quoi que vous fassiez, le plancher reste à zéro. Une conversion lourde qui échouait auparavant avec une erreur 504 après 60 secondes devrait désormais aboutir (essayez l'OCR sur un long PDF numérisé). *Modifications des ressources, des délais d'expiration (timeouts) et de la mise à l'échelle vérifiées sur `Odoo_CloudRun`, Groupe 4 ; non réexécutées sur Stirling-PDF. Le plancher fixe est lu directement dans le code — uniquement dans le code.*

Mesurez le temps de la première requête après une période d'inactivité pour observer le démarrage à froid (cold start) que le module ne peut pas éliminer :

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info/status"
```

Le temps de démarrage à froid de Stirling-PDF sur Cloud Run n'a pas été mesuré.

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / canari.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur la précédente, avec une balise stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, font échouer le plan. C'est un moyen sûr de tester un nouveau `application_version` (Lab 3) : une version (release) qui rend un outil défectueux n'affecte que 10 % des requêtes.
- **La montée en charge (scale-out) est sûre ici.** Stirling-PDF ne conserve rien entre les requêtes (pas de sessions sur disque significatives avec la connexion désactivée, pas de cache), de sorte que n'importe quelle instance peut servir n'importe quelle requête.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` inférieur à 2 Gio : les conversions basées sur LibreOffice peuvent être tuées en cours de requête. Le cycle du 10-09-2026 a prouvé que la conversion fonctionne à 2 Gio, mais pas en dessous.
- `container_port` (Groupe 0) n'est pas lu : le port est fixé à 8080 par la configuration partagée.
- `timeout_seconds` est une limite par requête ; un job d'OCR de plusieurs centaines de pages peut tout de même la dépasser.
- Augmenter `max_instance_count` élève le plafond de coût qu'un visiteur anonyme peut engendrer pendant que le service est ouvert (Lab 5).

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "2Gi"
timeout_seconds     = 60
max_instance_count  = 3
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (revert) crée une révision supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Stirling-PDF et exiger une
> connexion Google avant quiconque ne puisse télécharger un document.

**Vous allez :** restreindre le trafic entrant (ingress) et observer l'erreur 404 distincte · choisir un mode de trafic sortant (egress) · appliquer IAP et observer les gard Fous au moment du plan.
**Temps :** 15 min (entrées/sorties) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Google Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

De tous les labs, celui-ci est le plus important pour Stirling-PDF : avec `enable_login = false` et `ingress_settings = "all"`, le déploiement par défaut est un processeur de documents public et non authentifié.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'all' pour l'internet public, 'internal' pour un accès exclusif au VPC, ou 'internal-and-cloud-load-balancing' en présence d'un équilibreur de charge en amont. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé via le réseau VPC. Utilisez 'ALL_TRAFFIC' ou 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification par identité Google avant d'accéder à StirlingPDF. Recommandé pour les déploiements internes ou réservés à une organisation. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/v1/info/status" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/api/v1/info/status` renvoie 200.
*Vérifié sur `Odoo_CloudRun`, Groupe 5 ; non réexécuté sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) — la méthode recommandée pour rendre cette instance privée :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info/status"` non authentifiée renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la liste des outils Stirling-PDF. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique le service agent IAP comme appelant (invoker) et aucun `allUsers`. Les scripts qui appelaient l'API avec un simple `curl` (Tâche 2) nécessitent désormais un jeton d'identité (identity token). *Les garde-fous IAP et le code 403 ont été vérifiés sur `Odoo_CloudRun` (Groupe 5) ; non réexécutés sur Stirling-PDF.*
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant qu'aucune modification ne soit apportée. C'est voulu : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Stirling-PDF accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine tout le trafic sortant de Stirling-PDF à travers le VPC. Avec sa configuration par défaut, Stirling-PDF n'a aucune dépendance sortante connue de ce lab, le service doit donc continuer à répondre 200 ; consultez les journaux (logs) si un outil qui récupère une URL (par exemple HTML-to-PDF depuis une adresse web) cesse de fonctionner.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = entrée interne (ingress) ; page `Error 404 (Not Found)!!1` de Google = autorisation d'invocation manquante ; propre page d'erreur de Stirling-PDF = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- L'IAP contrôle **qui** accède au service ; il ne limite pas le volume de travail que les utilisateurs peuvent soumettre. `max_instance_count` (Lab 4) constitue le plafond de coûts.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver l'IAP rétablit la liaison d'invocation publique — et l'instance ouverte.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter un paramètre Stirling-PDF simple · référencer un secret Secret Manager existant · observer la conversion d'une variable simple nommée d'après un secret en secret · ajouter une annotation de service personnalisée et des étiquettes (labels) de service · comprendre pourquoi les champs de rotation n'ont aucun effet ici.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair supplémentaires injectées dans la révision Cloud Run au moment de l'exécution. La connexion (SECURITY_ENABLELOGIN) et les paramètres régionaux (SYSTEM_DEFAULTLOCALE) sont définis via enable_login / default_locale ; utilisez ceci pour toute surcharge Stirling-PDF supplémentaire. (ex. &#123; SYSTEM_MAXFILESIZE = "100" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association (map) du nom de variable d'environnement au nom de secret Secret Manager. (ex. &#123; EXTRA_SECRET = "my-stirlingpdf-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Nombre de secondes à attendre après la création d'un secret avant de continuer. Permet d'attendre la fin de la réplication globale de Secret Manager. Plage valide : 0–300. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (ex. : '2592000s' pour 30 jours). |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job de rotation automatique des mots de passe. Non applicable à Stirling-PDF — laisser à false. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation de secret avant de redémarrer le service. (ex. : 90) |

`enable_auto_password_rotation` et `rotation_propagation_delay_sec` renouvellent le mot de passe de la **base de données** ; Stirling-PDF n'en a pas. Le socle (foundation) crée le job de rotation uniquement lorsqu'il trouve l'instance Cloud SQL de l'application, et avec `database_type = "NONE"` il n'en trouve aucune, donc activer la rotation ne crée rien. Normalement, le socle refuserait `enable_auto_password_rotation = true` au moment du plan (plan-time) en l'absence de base de données, mais ce wrapper ne transmet pas `database_type` au socle, de sorte que la vérification lit la valeur par défaut du socle (`POSTGRES`) et laisse passer l'opération : l'apply réussit et rien ne change (Lab 12). *Code uniquement.*

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation limitant l'emplacement) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Définissez ensuite :

```hcl
environment_variables = {
  SYSTEM_MAXFILESIZE = "100"               # the module's own example of a Stirling-PDF override
  LAB_PASSWORD       = "not-a-real-secret" # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { API_KEY = "lab-api-key" }               # existing secret by NAME
service_annotations          = { "lab.example.com/owner" = "platform-team" }  # NOT run.googleapis.com/*
service_labels               = { tier = "frontend" }
secret_propagation_delay     = 45
```

Ne définissez pas `SECURITY_ENABLELOGIN` ou `SYSTEM_DEFAULTLOCALE` ici — elles proviennent de `enable_login` et `default_locale` (Lab 3).

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
# Plain vs secret-backed variables on the live revision
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "SYSTEM_MAXFILESIZE|LAB_PASSWORD|API_KEY"
# expect SYSTEM_MAXFILESIZE with a plain value; LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. Stirling-PDF ignore `LAB_PASSWORD` et `API_KEY` ; elles démontrent uniquement la distribution. La prise en charge de `SYSTEM_MAXFILESIZE` par cette version de Stirling-PDF relève de son propre comportement et n'a pas été vérifiée. *Vérifié sur `App_CloudRun`, Groupe 5 ; non réexécuté sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Remplacez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "${SERVICE}-env-lab-password" --project="$PROJECT" --format="yaml(rotation,topics)"` (utilisez le nom affiché par la commande list). Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'affecte pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas (sur ce service avec mise à l'échelle à zéro (scale-to-zero), il s'agit généralement du prochain démarrage à froid).
- `secret_rotation_period` programme uniquement une notification. En l'absence de base de données, aucune rotation n'est effectuée.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre pourquoi la sauvegarde de base de données du socle n'a rien à sauvegarder sur ce module,
> et constater qu'une demande d'importation est ignorée silencieusement plutôt que refusée.

**Vous allez :** confirmer qu'aucun job ni planning d'exportation n'existe · constater que `backup_retention_days` n'a
rien à traiter · demander une importation et observer qu'aucune action n'est effectuée. **Durée :** 10 min · **Coût :**
aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les jobs de sauvegarde automatisés. StirlingPDF est sans état (stateless) ; ce planning s'applique uniquement si les sauvegardes sont configurées séparément. (ex. '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le compartiment GCS de sauvegarde. |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'importation unique lors du déploiement. Généralement non utilisé pour StirlingPDF. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'importation de sauvegarde. Utilisez 'gcs' ou 'gdrive'. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. (ex. : 'sql', 'tar', 'gz') |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

**Ce qui s'applique ici.** Le job d'exportation du socle, son planning et l'importation fonctionnent tous sur une base de données Cloud SQL. Avec `database_type = "NONE"`, le socle ne trouve aucune instance, il ne crée donc aucun job `db-export` ni aucun planificateur (scheduler), et `backup_schedule` ne change rien — même si le formulaire affiche une valeur par défaut de `0 2 * * *` nocturne. Le bucket de sauvegardes `gcs-$SERVICE-backups` est tout de même créé, et `backup_retention_days` n'a rien à traiter : il ne s'agit pas d'une règle de cycle de vie du bucket, mais de la période après laquelle un job de sauvegarde supprime ses propres archives, et ce site ne comporte aucun job de sauvegarde. Aucun exemple `backup.sql` n'est importé : la configuration Stirling-PDF partagée n'en fournit aucun. Stirling-PDF n'a aucune donnée à protéger — les documents traités sont renvoyés à l'appelant et ne sont pas conservés.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Ce site ne comporte aucun job de sauvegarde, la valeur n'a donc rien à traiter ; le service n'est pas modifié. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-db-export"   # none
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # none
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Soumettez à présent `enable_backup_import = true` (avec `backup_file = "backup.sql"`). Sur les modules qui transmettent `database_type = "NONE"` au socle et ne disposent ni d'un dossier sur le disque partagé ni de leur propre bucket, le plan refuse l'opération avec le message suivant : *"enable_backup_import = true needs something to restore into: this site has no database (database_type = "NONE"), no folder on the shared disk (enable_nfs) and no bucket of its own."* **Sur Stirling-PDF, cela ne se produit pas** : ce wrapper ne transmet pas `database_type`, de sorte que la vérification lit la valeur par défaut du socle (`POSTGRES`) et valide l'opération. Les jobs d'importation dépendent de la découverte d'une base de données, ou d'un dossier sur le disque partagé ou d'un bucket vers lequel restaurer les données, et ce site n'en possède aucun ; l'apply réussit donc sans rien créer. *Code uniquement — la configuration « sans base de données » est validée sur `App_CloudRun`, mais la transmission silencieuse est spécifique à ce wrapper et n'a pas été exécutée.*

#### Points de vigilance {#watch-out-for-5}

- Un job `backup_schedule` nocturne présent dans le formulaire ne constitue pas une sauvegarde. Rien ici n'est sauvegardé, et rien
  ne doit l'être.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service · observer une vérification au moment du plan (plan-time guard) sur les bascules de Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les stages de Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

Stirling-PDF est déployé à partir d'une image amont pré-construite ; il n'y a donc pas de code source dans ce module pour alimenter un pipeline de build. La CI/CD n'est utile ici que si vous maintenez votre propre image Stirling-PDF dans un dépôt GitHub ; pour l'image standard, un changement de version via **Update** (Lab 3) constitue l'ensemble du processus de release.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build pour les builds et déploiements automatisés lors d'un push de code. Nécessite github_repository_url et une authentification. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger a la valeur true. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (Personal Access Token) utilisé pour authentifier Cloud Build. Requis lorsque enable_cicd_trigger a la valeur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token pour les dépôts d'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du déclencheur Cloud Build. Contrôle les branches, les chemins de fichiers et les variables de substitution. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Cloud Deploy géré avec des étapes de promotion. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

Le mode d'évaluation de Binary Authorization ne figure pas sur ce formulaire : la variable cachée
`binauthz_evaluation_mode` n'est pas transmise au socle, de sorte que la valeur par défaut du socle s'applique.

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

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

**Update**. `enable_binary_authorization` n'est pas sécurisé pour les mises à jour : le service est mis à jour avec une référence de politique Binary Authorization (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
# Binary Authorization is set on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "binary-authorization"
# expect run.googleapis.com/binary-authorization: default

# The project policy and its evaluation mode
gcloud container binauthz policy export --project="$PROJECT"
gcloud container binauthz attestors list --project="$PROJECT"
```

L'image mise en miroir doit être référencée avec un domaine de registre pour que Binary Authorization l'accepte ; le socle qualifie les images Docker Hub après avoir résolu leur condensé (digest). *Vérifié sur
`App_CloudRun`, Groupe 8 ; le chemin du condensé Binary
Authorization pour une image pré-construite n'est **pas testé**. Non réexécuté sur Stirling-PDF.*

Si vous avez configuré CI/CD :

```bash
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"
# push a commit to the matching branch, then:
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime)"
```

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-5}

- **Barrière de sécurité.** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : le plan échoue avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services d'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.
- Cloud Deploy est un **second chemin de code** : chaque étape possède son propre service et ses propres jobs (il n'y a pas de base de données ici). Un déploiement pré-construit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** constater que les scripts SQL personnalisés nécessitent une base de données, et que sur ce module, la requête est ignorée silencieusement plutôt que refusée.

**Vous allez :** soumettre la fonction et lire le plan · comprendre ce que sélectionnent les champs du serveur NFS dans ce groupe.
**Durée :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à StirlingPDF (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL. Non applicable à StirlingPDF. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à StirlingPDF. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL en tant qu'utilisateur root. Non applicable à StirlingPDF. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Stirling-PDF n'en a pas.

`nfs_instance_name` et `nfs_instance_base_name` se trouvent dans ce groupe sur le formulaire mais appartiennent au partage NFS du Lab 11 : le premier cible une VM NFS existante au lieu de découvrir automatiquement celle de Services_GCP, le second nomme une VM intégrée dans un projet sans Services_GCP. Les deux ne sont lus que lorsque `enable_nfs = true` ; avec la valeur par défaut `false`, ils ne modifient rien.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-backups"   # any existing bucket
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Sur un module qui transmet `database_type`, le plan échoue avec le message *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Ce wrapper ne le transmet pas, le contrôle est donc validé ; le job `custom-sql` n'est créé que lorsqu'une base de données est découverte, l'apply réussit donc et rien ne s'exécute. `custom_sql_scripts_use_root` n'est lu que par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-custom-sql"   # none
```

*Code uniquement — non exécuté sur aucun module. La condition de garde et son contournement sont lus depuis `App_CloudRun/validation.tf`
et `StirlingPDF_CloudRun/main.tf`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor & CDN (Groupe 10) {#lab-10--cloud-armor--cdn-group-10}

> **Objectif :** placer un équilibreur de charge HTTPS global doté d'un WAF Cloud Armor et d'un CDN en amont de Stirling-PDF, et prouver que le WAF bloque les attaques.

**Vous allez :** voir la protection CDN-sans-Armor se déclencher · provisionner l'équilibreur de charge, la règle (policy) et un certificat nip.io sans configuration · confirmer que la règle est associée et que le CDN est activé · observer une sonde XSS transformée en erreur 403 · voir l'URL directe `run.app` fermée.
**Durée :** 30 à 40 min (l'émission du certificat prend 10 à 30 min) · **Coût :** **oui** — les règles de transmission (forwarding rules), une IP globale et la règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun ; un domaine personnalisé est optionnel et nécessite le contrôle du DNS.

Pour une instance Stirling-PDF ouverte, le blocage basé sur le taux (rate-limiting) du WAF est l'élément qui compte : il limite le débit d'un client unique qui inonde le service de requêtes de conversion. Les descriptions du module concernant `enable_redis` mentionnent la limitation de débit ; cela a été copié à partir d'un autre module — Stirling-PDF n'effectue aucune limitation de débit propre ici (Lab 21).

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée en amont d'un équilibreur de charge HTTPS global. Recommandé pour protéger StirlingPDF contre les abus ou les attaques par déni de service (DDoS). |
| `admin_ip_ranges` | `[]` | Yes | Plages d'adresses IP CIDR autorisées à contourner les restrictions réseau pour l'accès administrateur. |
| `application_domains` | `[]` | Yes | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (par ex. ['search.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |

#### Étape 1 — Configurer {#step-1--configure-8}

1. *(Vérification de garde.)* Soumettez `enable_cdn = true` seul : le plan échoue, car aucun équilibreur de charge n'est présent pour y associer le CDN.
2. Définissez :

```hcl
enable_cloud_armor = true
enable_cdn         = true
admin_ip_ranges    = ["203.0.113.0/24"]   # a SPECIFIC trusted range (documentation range here) — never 0.0.0.0/0
# application_domains = ["pdf.<your-domain>"]   # optional: then add a DNS A record to the LB IP
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Crée environ 17 ressources (~5-8 min). L'accès au service change, l'URL `run.app` est donc fermée.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
export LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
export LB_HOST="${LB_IP//./-}.nip.io"
echo "https://$LB_HOST"

# 1. Policy exists and 2. is ATTACHED to the backend; 3. CDN is on
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="yaml(securityPolicy,enableCDN)"                         # expect …/$SERVICE-waf-policy, enableCDN: true
# 4. Rules: admin allow at 100, WAF 1000–1003, rate-based ban at 2000, default allow last
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.match.config.srcIpRanges)"

# Certificate status (PROVISIONING until it is ACTIVE)
gcloud compute ssl-certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.status)"

# Through the LB (once the certificate is ACTIVE)
curl -s -o /dev/null -w "via LB: %{http_code}\n" "https://$LB_HOST/api/v1/info/status"    # expect 200
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/api/v1/info/status"   # expect 404 (ingress)
```

Testez ensuite le WAF. Prévoyez **5 à 10 minutes après l'apply** pour que les règles prennent effet :

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                        # expect 200
```

Une véritable opération PDF via l'équilibreur de charge (répéter l'étape 2 de la Tâche 2 sur `https://$LB_HOST`) prouve toute la chaîne — LB → Cloud Armor → NEG sans serveur → Cloud Run. Les tests de santé du backend ne sont pas pris en charge pour les NEG sans serveur, la réponse HTTP constitue donc le seul signal. *Vérifié sur `Odoo_CloudRun`, Groupe 10 — XSS/SQLi 403 ; non réexécuté sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-6}

- `curl -sI "http://$LB_HOST/"` renvoie une redirection vers `https://$LB_HOST/` avec conservation de l'hôte. Appeler l'application par son IP brute génère une erreur de non-correspondance de certificat ; utilisez toujours l'hôte nip.io.
- Télécharger un fichier PDF volumineux via l'équilibreur de charge : les règles préconfigurées du WAF inspectent le corps des requêtes, et un téléchargement binaire peut occasionnellement en déclencher une. Le fait qu'une opération Stirling-PDF quelconque soit bloquée n'a pas été testé — si un outil renvoie 403 uniquement via l'équilibreur de charge, consultez les journaux (logs) de la politique.
- Le CDN ne met en cache que les réponses explicitement déclarées comme pouvant l'être ; les documents traités par Stirling-PDF sont des réponses POST et ne sont pas mis en cache.

#### Points de vigilance {#watch-out-for-7}

- Ne conservez pas de requête vers l'URL directe `run.app` comme signal de santé : elle est fermée par conception dès que l'équilibreur de charge est activé.
- Le certificat d'un domaine personnalisé reste `PROVISIONING` tant que son enregistrement DNS A ne pointe pas vers `$LB_IP`.
- N'insérez jamais `0.0.0.0/0` dans `admin_ip_ranges` ; cela exempte tout le monde du WAF.

#### Rétablir {#revert-8}

```hcl
enable_cdn         = false
enable_cloud_armor = false
admin_ip_ranges    = []
```

L'équilibreur de charge, le certificat, l'adresse IP et la règle sont détruits et l'accès revient à votre valeur `ingress_settings` (`all`), ce qui rouvre l'URL `run.app`. Si vous avez utilisé un domaine personnalisé, supprimez vous-même son enregistrement DNS.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS FUSE à un service qui ne dispose d'aucun stockage propre, et comprendre pourquoi Stirling-PDF n'en a pas besoin.

**Vous allez :** activer la création de bucket et ajouter un bucket · le monter dans la révision · relire le montage · voir ce qu'ajouterait le système NFS.
**Durée :** 20 à 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été exercées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Détermine si le module provisionne des buckets GCS. StirlingPDF est sans état (stateless) et ne nécessite généralement aucun stockage persistant. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner. Utilisé uniquement lorsque create_cloud_storage est défini sur true. |
| `enable_nfs` | `false` | **No** | Provisionne un dossier réseau partagé (NFS) et le monte dans le conteneur. StirlingPDF est sans état et ne requiert pas de système NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. Nécessite l'environnement d'exécution de 2e génération (gen2). |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et attribue au compte de service GCS le rôle d'chiffreur/déchiffreur (encrypter/decrypter). |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement CMEK des images de conteneurs. |

**Pourquoi les valeurs par défaut sont vides.** Stirling-PDF traite chaque document importé dans le cadre de la requête
et renvoie le résultat ; rien de ce dont il a besoin ne survit à la requête. La configuration partagée
ne demande donc aucun bucket, aucun volume GCS Fuse et aucun partage NFS, et le cycle du 10-09-2026 a confirmé
qu'aucun élément important n'est écrit dans un chemin éphémère. Un bucket n'est utile que si *vous* souhaitez
conserver des entrées ou des sorties à côté du service — par exemple pour un job qui vous appartient (lab 13).

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "files", storage_class = "STANDARD", versioning_enabled = true },
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "files"
  { name = "files", bucket_name = "", mount_path = "/mnt/files", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-files` et déploie un nouveau réplica avec le volume GCS Fuse. Environ 3 à 5 minutes.
`create_cloud_storage` n'est pas sécurisé pour les mises à jour, le formulaire émet donc un avertissement ; rien d'existant n'est remplacé.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-files at /mnt/files
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info/status"   # still 200
```

Stirling-PDF ne lit ni n'écrit `/mnt/files` de manière autonome ; le point de montage est présent pour votre propre usage.
*Création de bucket et montages GCS Fuse sur Cloud Run vérifiés sur `Odoo_CloudRun`, groupe 11 ; non réexécutés sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-7}

- `enable_nfs = true` monte le partage NFS de Services_GCP sur `nfs_mount_path` (`/mnt/nfs`). Cela
  ne fournit à Stirling-PDF aucun élément qu'il utilise, et c'est ce qui rend l'hôte Redis par défaut disponible
  (lab 21) — ne l'activez que si vous avez besoin d'un système de fichiers partagé pour vos propres jobs.
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-files" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-8}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).
- Ne montez pas de bucket sur un chemin utilisé par Stirling-PDF pour ses propres fichiers : un montage masque tout ce
  que l'image conserve à cet emplacement.

#### Rétablir {#revert-9}

```hcl
gcs_volumes          = []
storage_buckets      = []
create_cloud_storage = false
```

Ceci supprime `gcs-$SERVICE-files` et retire le montage de la révision suivante.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » de Stirling-PDF et identifier les champs
> de base de données sans effet ici.

**Vous allez :** confirmer l'absence de base de données Cloud SQL, de proxy ou de secret de mot de passe · voir quels champs
de ce groupe (et de ses voisins masqués) sont inertes sur Stirling-PDF.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non utilisé par Stirling-PDF. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version de Secret Manager alors que la base de données conserve toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |

**Ce qui s'applique ici.** La configuration Stirling-PDF partagée fixe `database_type = "NONE"` et
`enable_cloudsql_volume = false`, et c'est ce que le module socle utilise. Ainsi, le module socle
ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe et aucun job de base de données, de sorte
que `database_password_length` ne modifie rien. Les variables masquées `database_type` et
`enable_cloudsql_volume` (groupe 0) ne sont **pas** transmises du tout au module socle — les
contrôles au moment du plan qui refuseraient normalement la rotation, le SQL personnalisé ou un import sans base de données
ne s'activent donc pas sur ce module (labs 6, 7, 9) ; ces fonctionnalités sont à la place ignorées silencieusement.
Le module socle écrit tout de même `DB_NAME`, `DB_USER`, `DB_PORT`, `DB_HOST` et `DB_IP` dans
l'environnement (placeholders ici), et les alias `db_*_env_var_name` (groupe 0) les copieraient
sous d'autres noms ; Stirling-PDF n'en lit aucun.

#### Étape 1 — Configurer {#step-1--configure-10}

Rien à modifier. Lisez plutôt l'état déployé.

#### Étape 2 — Appliquer {#step-2--apply-10}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                   # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"                 # none
```

*`database_type = "NONE"` avec `enable_cloudsql_volume = false` est validé sur `App_CloudRun` ; l'absence de
base de données, de bucket et de volume sur Stirling-PDF a été confirmée lors du cycle du 10-09-2026.*

#### Points de vigilance {#watch-out-for-9}

- **Il n'y a pas de base de données à ajouter.** Ni `database_type` ni `enable_cloudsql_volume` ne parviennent
  au module socle depuis ce wrapper ; par conséquent, les modifier sur un déploiement n'a aucun effet.

#### Rétablir {#revert-10}

Rien à annuler.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et périodiques autour de Stirling-PDF.

**Vous allez :** ajouter un job d'initialisation qui s'exécute lors du apply · ajouter un job planifié qui appelle
l'endpoint de statut de Stirling-PDF · exécuter le job planifié à la demande.
**Durée :** 20 à 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant le déploiement. Stirling-PDF est sans état et ne nécessite aucun job d'initialisation. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run. (par ex. pour le préchauffage périodique du cache) |

Stirling-PDF n'a aucun job par défaut — il n'y a pas de base de données à créer ni de fichiers à préparer — de sorte que
seuls les jobs que vous listez s'exécutent.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [{
  name = "lab-marker", description = "Prove an init job runs on apply"
  image = "alpine:3.19", execute_on_apply = true
  command = ["/bin/sh", "-c"]
  args = ["date -u && echo 'lab init job ran'"]
  cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
cron_jobs = [{
  name = "status-ping", schedule = "17 3 * * *", image = "curlimages/curl:8.8.0"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null \"$CLOUDRUN_SERVICE_URL/api/v1/info/status\" && echo 'status ok'"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Le job planifié lit `CLOUDRUN_SERVICE_URL`, l'URL prédite du service, que le module socle
injecte dans le service et dans chaque job cron en même temps que les autres variables de la plateforme.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-status-ping` ainsi que le déclencheur de planification (scheduler), et exécute le job
d'initialisation. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
gcloud run jobs executions list --job="$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-status-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-status-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-status-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # status ok
```

Attendu : le job d'initialisation a réussi, le planificateur est `ENABLED` avec votre cron, et l'exécution manuelle
renvoie les logs `status ok`. *Jobs d'initialisation et cron vérifiés sur `Odoo_CloudRun`, groupe 13 ; non réexécutés sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Chaque exécution du job ping réveille une instance à l'échelle zéro ; il s'agit d'un test et non d'un mécanisme
  de maintien à chaud.

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- Si vous avez fermé l'ingress public (lab 5) ou activé IAP, la requête du job ping est refusée : un job
  appelant l'URL `run.app` nécessite une sortie (egress) `ALL_TRAFFIC` pour un ingress interne, ou un jeton
  d'identité pour IAP.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Stirling-PDF en fonction de son temps de démarrage, ajouter votre propre alerte
> de métrique et comprendre pourquoi ce module ne bénéficie jamais de test de disponibilité.

**Vous allez :** inspecter et ajuster les sondes en direct · ajouter une alerte sur le volume de requêtes · demander un test
de disponibilité et confirmer qu'aucun n'est créé.
**Durée :** 20 min · **Coût :** faible (la règle d'alerte) · **Prérequis :** `support_users`
(lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration de la sonde de démarrage (startup probe). StirlingPDF démarre rapidement ; un court délai initial suffit. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration de la sonde de vivacité. Vérifie périodiquement si le conteneur StirlingPDF en cours d'exécution est sain. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration pour un test de disponibilité Cloud Monitoring qui sonde périodiquement le service StirlingPDF. Exemple : &#123; enabled = true, path = "/api/v1/info/status", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

`startup_probe` et `liveness_probe` sont actifs : la configuration partagée les transmet au
socle en tant que sondes de démarrage et de vivacité de la révision, toutes deux `HTTP` sur `/api/v1/info/status`.
La sonde de démarrage laisse environ 70 secondes (`10 + 6 × 10`) à la JVM pour s'initialiser. Le
paramètre `readiness_probe` de la configuration partagée n'a aucun effet sur Cloud Run. Les variables cachées
`health_check_config` et `startup_probe_config` ne sont pas lues.

**Pas de test de disponibilité, peu importe ce que vous définissez.** Le socle crée un test de disponibilité uniquement pour un service
qui maintient au moins une instance active (warm), car un test effectué sur un service avec mise à l'échelle à zéro
le signale soit comme arrêté pendant qu'il est en veille, soit le maintient actif et le facture silencieusement comme toujours actif (always-on). Ce
wrapper corrige `min_instance_count = 0` (Lab 4), de sorte que `uptime_check_config` ne peut jamais prendre effet
ici.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/api/v1/info/status", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "stirlingpdf-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/info/status"
  initial_delay_seconds = 20, timeout_seconds = 5, period_seconds = 10, failure_threshold = 9
}
```

La fenêtre de démarrage plus longue (20 + 9 × 10 = 110 s) est utile si vous avez augmenté `memory_limit` et que la
JVM met plus de temps à démarrer, ou sur une région fortement sollicitée.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée votre règle d'alerte (ainsi que les règles processeur/mémoire, maintenant que la surveillance est configurée) et déploie
une nouvelle révision pour la modification de la sonde. **Aucun test de disponibilité n'est créé.** Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path)" | grep "$SERVICE"                  # nothing
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de démarrage affiche `initialDelaySeconds: 20` et `failureThreshold: 9` sur
`/api/v1/info/status` ; pas de test de disponibilité pour `$SERVICE` ; une règle `$SERVICE-stirlingpdf-request-volume`.
*Modifications de sondes et règles d'alerte vérifiées sur `Odoo_CloudRun`, Groupe 14 ; le verrou du test de disponibilité est lu
depuis `App_CloudRun/monitoring.tf` et le plancher fixe depuis `stirlingpdf.tf` — code uniquement. Non réexécuté
sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-9}

- Pour surveiller la disponibilité sans test de disponibilité, créez une alerte sur les symptômes d'échec : une règle sur
  `run.googleapis.com/request_count` filtrée sur les réponses 5xx, ou une alerte basée sur les logs en cas d'échec des sondes de démarrage.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), configurez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte — les conversions importantes rendent la latence naturellement irrégulière (spiky).

#### Points de vigilance {#watch-out-for-11}

- Ne pointez aucun moniteur externe sur `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin,
  de sorte que le test échouerait indéfiniment alors que le service est sain.
- `/api/v1/info/status` n'est pas authentifié lorsque la connexion est désactivée. Si vous activez `enable_login` (Lab 3)
  et qu'une sonde commence à échouer, vérifiez si cette version sert toujours le chemin sans session ;
  ce point n'a pas été testé.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/v1/info/status" }
alert_policies      = []
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/info/status"
  initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis et l'impact de la configuration d'un mot de passe.

**Ce que vous allez faire :** lire les variables Redis injectées · changer le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

**Stirling-PDF n'utilise pas Redis.** Laissez `enable_redis = false`. L'activer a seulement pour effet de faire
injecter par le socle des variables `REDIS_*` que Stirling-PDF ne lit jamais. La description de ce champ par le module
(« rate limiting and bot detection … recommended for public-facing deployments ») a été
copiée d'un autre module et ne correspond à aucune fonctionnalité de Stirling-PDF ; utilisez Cloud Armor (Lab 10) ou IAP
(Lab 5) pour protéger une instance publique. Ce lab est donc uniquement une démonstration de ce que
le socle injecte. Si `redis_host` est vide, `enable_redis = true` nécessite également `enable_nfs = true`
ou un serveur NFS accessible, sinon le plan échoue.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Active Redis pour la limitation du taux de requêtes (rate limiting) et la détection de bots sur StirlingPDF. Recommandé pour les déploiements publics afin de prévenir les abus. Lorsque la valeur est vraie (true), configurez redis_host ou le module utilisera 127.0.0.1 par défaut. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est à vrai (par ex. '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laisse vide si Redis ne requiert pas d'authentification. Traité comme sensible. Définir une valeur MODIFIE également ce que le module socle injecte : tant qu'il est vide, le module socle injecte REDIS_URL (redis://host:port) ; une fois défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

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

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie. *Vérifié sur `App_CloudRun`, Groupe 11 ; non réexécuté sur Stirling-PDF.*

#### Pour aller plus loin {#explore-further-10}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-12}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis — Stirling-PDF en fait partie.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

Les variables `REDIS_*` et le secret d'authentification sont supprimés.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès au réseau VPC-SC. Découverte automatique si vide. |
| `vpc_sc_dry_run` | `true` | Yes | Lorsque cette option est activée, les violations de VPC-SC sont journalisées mais pas bloquées. Recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Découverte automatique si vide. |
| `enable_audit_logging` | `false` | **No** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge. Augmente le volume des logs et les coûts de stockage. |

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

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **même si vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée. *Vérifié sur `App_CloudRun`, Groupe 18 — configuration d'audit lue et VPC-SC ignoré sans organisation ; non réexécuté sur Stirling-PDF.*

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-11}

- Lisez un secret (par exemple `lab-api-key` du Lab 6 : `gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de logs (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée. Stirling-PDF ne contient aucun secret.

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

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

2. **Mettez à l'échelle (Scale)** en modifiant `cpu_limit`, `memory_limit`, `timeout_seconds` et `max_instance_count`
   puis en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, par conséquent une
   modification manuelle `gcloud` serait annulée lors du prochain apply. Le plancher reste à zéro instance
   (Lab 4).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** ; le nouveau
   tag est copié dans Artifact Registry et une nouvelle révision est déployée — aucune étape de migration n'est nécessaire, car
   il n'y a pas de schéma de base de données. Éinglelez (pin) un tag testé plutôt que `latest`, et utilisez une répartition du trafic (traffic split) pour un
   déploiement prudent (Labs 3 et 4).

4. **Maintenez le contrôle d'accès.** Vérifiez après chaque modification que l'instance n'est pas ouverte à un public
   plus large que prévu : `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"`
   n'affiche `allUsers` que lorsqu'elle est publique (Lab 5).

5. **Jobs et buckets que vous avez ajoutés :**

   ```bash
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # only yours (Lab 13)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"  # backups (+ yours, Lab 11)
   ```

6. **Attention aux quotas régionaux.** Un démarrage à froid nécessite du quota CPU Cloud Run ; dans un projet où d'autres services l'occupent 24 h/24 et 7 j/7, la première requête adressée à Stirling-PDF après une période d'inactivité peut échouer avec `Quota exceeded`. N'utilisez jamais `gcloud run services update --scaling=0` sur un service, car cela le bloque définitivement à zéro instance tout en continuant de signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs (Lab 13)
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU et de la mémoire. Surveillez la mémoire lors des opérations d'OCR et des conversions : une utilisation soutenue proche de la limite est le signal qu'il faut augmenter `memory_limit`. Le module crée des règles d'alerte sur le CPU et la mémoire lorsque la surveillance est configurée (`support_users` ou `alert_policies`). Il n'y a **pas de test de disponibilité (uptime check)** sur ce module, car il passe toujours à l'échelle zéro (Lab 14).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Des techniques durables pour les modes de défaillance que vous rencontrerez le plus probablement. Il s'agit de
diagnostics au niveau de la plateforme, qui ne changent pas avec les versions de Stirling-PDF.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs au démarrage. La sonde de vivacité appelle `/api/v1/info/status` et laisse environ 70 secondes au JVM pour démarrer ; un démarrage plus lent (image plus volumineuse, région occupée) nécessite un délai `startup_probe` plus long (Lab 14), et non un chemin différent. Le trafic reste sur la révision précédente tant que la nouvelle échoue.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Première requête lente :** attendu — le service passe à l'échelle zéro et le module ne propose aucun moyen de maintenir une instancia chaude (Lab 4).
- **Conteneur arrêté (killed) lors d'une conversion :** augmentez `memory_limit` (plancher à 2 GiB ; les traitements lourds d'OCR ou de conversion peuvent nécessiter 4 GiB ou plus).
- **504 sur un fichier volumineux :** la requête a dépassé `timeout_seconds` (valeur par défaut : 60) ; augmentez cette valeur (Lab 4).
- **404 sans logs de conteneur :** lisez le titre de la page — page d'erreur propre à Stirling-PDF, page `Error 404 (Not Found)!!1` de Google (`run.invoker` manquant ou chemin géré par le front-end tel que `/healthz`), ou l'entrée (ingress) `404 Page not found` (Lab 5). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **403 sur chaque requête :** IAP est activé (Lab 5) ou le WAF l'a bloqué (Lab 10) — la page IAP et une erreur 403 de Cloud Armor ont un aspect différent ; lisez le corps de la réponse.
- **Utilisateurs connectés ou paramètres disparus :** avec `enable_login = true`, l'état propre de Stirling-PDF réside à l'intérieur du conteneur, qui est remplacé lors d'un passage à l'échelle zéro et à chaque action **Update** (Lab 3).
- **Échec de la mise en miroir des images :** consultez l'historique de Cloud Build ; la copie récupère l'image depuis Docker Hub, donc un tag qui n'existe pas en amont échoue ici. Vérifiez le tag que vous avez défini dans `application_version`.
- **Une fonctionnalité de base de données « activée » n'a eu aucun effet :** la rotation, le SQL personnalisé et l'import de sauvegarde n'ont aucune base de données sur laquelle agir, et sur ce module, la formule (plan) ne les refuse pas (Labs 7, 9, 12).
- **Les sondes du WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour s'appliquer après un apply (Lab 10).
- **`Quota exceeded` / 503 sans logs lors d'un démarrage à froid :** le quota CPU régional Cloud Run est épuisé par des services permanents (always-on) situés ailleurs dans le projet ; réduisez l'échelle de ces derniers et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé : le service Cloud Run, le bucket de sauvegardes, ainsi que tous les buckets, jobs et secrets que vous avez ajoutés lors des labs de fonctionnalités, de même que l'image mise en miroir. Stirling-PDF ne conserve aucune donnée, il n'y a donc rien à exporter au préalable. Les ressources appartenant à **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Task 2 | Local `sample.pdf` / `rotated.pdf` | delete locally |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Stirling-PDF pour les tâches 3 à 6 {#stirling-pdf-specific-notes-for-tasks-36}

- **Sans état (stateless) par conception.** Rien de ce dont Stirling-PDF a besoin ne survit à une requête ; par conséquent, remplacer une instance, augmenter l'échelle ou effectuer un retour arrière (rollback) sur une révision ne perd rien — hormis, avec `enable_login = true`, l'état utilisateur interne au conteneur (Lab 3).
- **Ouvert par défaut.** La première chose à faire sur tout déploiement destiné à traiter de vrais documents est de le restreindre (Lab 5).
- **Toujours à froid après une période d'inactivité.** Le module fixe le plancher d'instances à zéro ; il n'y a pas d'instance chaude ni de test de disponibilité.
- **Mises à niveau.** Éinglez (pin) `application_version` ; `latest` peut sauter vers une nouvelle version majeure lors de n'importe quelle copie d'image.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

**Sur Stirling-PDF, beaucoup de ces éléments sont déclarés mais jamais transmis au socle, de sorte qu'ils n'ont aucun effet :** `min_instance_count` (fixé à `0` par le wrapper), `container_port` (fixé à 8080 par la configuration partagée), `container_resources` (la taille provient de `cpu_limit`/`memory_limit`, Lab 4), `database_type` et `enable_cloudsql_volume` (fixés par la configuration partagée ; voir le Lab 12 pour la conséquence), `display_name`, `description`, `application_display_name`, `application_description`, `binauthz_evaluation_mode`, `max_revisions_to_retain`, `max_images_to_retain`, `delete_untagged_images`, `image_retention_days`, `additional_services`, `additional_containers`, `container_build_config`, `health_check_config`, `startup_probe_config`, `service_url_env_var_name`, `network_name`, `nfs_volume_name`, `sql_instance_name`, `sql_instance_base_name`, `application_database_name`, `application_database_user`, `enable_postgres_extensions`, `postgres_extensions`, `enable_mysql_plugins`, `mysql_plugins`, `job_execution_wait_timeout`, `module_writable_secret_ids`, `prereq_subnet_cidr_override` et `backup_uri`. Les champs `db_*_env_var_name` sont transmis mais se contentent de copier les valeurs fictives `DB_*` du socle.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `40` | **No** (Non) | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à emprunter (impersonate) lors de l'appel des API GCP depuis des scripts shell. Requis pour les déploiements inter-projets où le runner Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants du runner. |
| `display_name` | `"Stirling-PDF"` | Oui | Nom lisible par l'humain pour l'application. Affiché dans l'UI de la plateforme et les tableaux de bord de surveillance (par exemple, « Stirling-PDF »). |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Remplit la description du service Cloud Run (par exemple, « boîte à outils Stirling-PDF »). |
| `container_port` | `8080` | Yes | Port TCP sur lequel écoute StirlingPDF à l'intérieur du conteneur. Par défaut, 8080. |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un sidecar Cloud SQL Auth Proxy. StirlingPDF n'utilise pas de base de données — laissez à false. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage (pruning). Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. StirlingPDF n'utilise pas de base de données — cela doit rester 'NONE'. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, par conséquent cette valeur n'y a AUCUN effet — vérifié en conditions réelles : définir à 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | see `variables.tf` | Yes | Configuration de la sonde de vivacité Cloud Run, qui vérifie périodiquement si le conteneur en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Assurez-vous que l'endpoint de vérification de santé répond rapidement et n'effectue pas d'opérations lourdes. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `min_instance_count` | `0` | Oui | Instances maintenues actives (warm). `0` = réduction à zéro. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration de la sonde de démarrage Cloud Run, qui détermine quand le conteneur est prêt à recevoir du trafic après son démarrage. Cloud Run ne route pas les requêtes vers l'instance tant que la sonde de démarrage n'a pas réussi. Utilisez des valeurs généreuses pour period_seconds et failure_threshold pour les applications à démarrage lent. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Stirling-PDF avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Épingler `application_version`, tracer l'image mise en miroir et la nouvelle révision qu'elle produit, et basculer la langue de l'UI et la connexion intégrée |
| Lab 4 — Exécution et passage à l'échelle | Dimensionner le CPU, la mémoire et le délai d'attente des requêtes pour les documents volumineux, comprendre pourquoi les démarrages à froid ne peuvent pas être supprimés ici, et répartir le trafic entre les révisions |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôler qui peut accéder à l'URL ouverte `run.app` et placer la connexion Google en amont de Stirling-PDF |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Comprenez pourquoi la sauvegarde de base de données n'a rien à sauvegarder ici, constatez que le paramètre de rétention n'a aucun effet et observez qu'une demande d'importation est ignorée silencieusement |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Comprenez que les scripts SQL personnalisés nécessitent une base de données et que, sur ce module, ils sont ignorés silencieusement plutôt que refusés |
| Lab 10 — Cloud Armor et CDN | Placez un équilibreur de charge HTTPS global, le WAF Cloud Armor et un CDN en amont du service, et observez le blocage d'une sonde XSS |
| Lab 11 — Cloud Storage et NFS | Ajoutez un bucket et un point de montage GCS Fuse pour les fichiers d'entrée/sortie, et comprenez pourquoi Stirling-PDF lui-même ne nécessite aucun stockage |
| Lab 12 — Database Backend | Understand Stirling-PDF's "no database" configuration and which database fields do nothing here |
| Lab 13 — Jobs et tâches planifiées | Ajoutez votre propre job d'initialisation ainsi qu'un job planifié qui appelle l'endpoint de statut de Stirling-PDF |
| Lab 14 — Observability & Health | Tune Stirling-PDF's probes, add a custom alert policy, and see why no uptime check is created |
| Lab 21 — Cache Redis | Découvrez précisément quelles variables Redis le module injecte, et pourquoi Stirling-PDF les ignore |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
