---
title: "Tandoor sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Tandoor sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Tandoor_CloudRun.md @ ce7fdd13 sha256:21280a56de78 -->

# Tandoor sur Cloud Run — Guide de lab {#tandoor-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Tandoor_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 45 minutes, dont une grande partie d'attente pour le premier
déploiement ; chaque lab de fonctionnalité 15 à 45 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

Tandoor Recipes est un gestionnaire de recettes et un planificateur de repas autohébergé : il importe des recettes depuis une URL
ou manuellement, ajuste les proportions d'ingrédients, planifie les repas sur un calendrier et établit des listes de courses, avec une
interface web et une API REST. Le module **Tandoor on Cloud Run** le déploie en tant que service Cloud Run avec
sa base de données sur Cloud SQL pour PostgreSQL 15 et ses images de recettes dans un bucket Cloud Storage monté
dans le conteneur. Il s'agit d'une fine surcouche. Les éléments spécifiques à Tandoor proviennent de la
configuration d'application Tandoor partagée : l'image en amont `vabene1111/recipes` (préconstruite,
mise en miroir dans Artifact Registry ; nginx et Gunicorn dans un seul conteneur, écoutant sur le port 80) ; les
noms de variables `POSTGRES_*` lus par Tandoor, mappés sur les paramètres de base de données de la plateforme, avec
`PGSSLMODE=require` car sur Cloud Run, ces noms portent l'IP privée de l'instance ; un bucket `data`
monté sur `/opt/recipes/mediafiles`, le répertoire `MEDIA_ROOT` de Tandoor, afin que les images de recettes importées
survivent aux révisions et à la mise à l'échelle à zéro (scale-to-zero) ; deux jobs d'installation, `db-init` (crée le rôle et la base de données)
et `create-superuser` (exécute les migrations Django et crée le premier administrateur) ; et deux secrets générés, la clé secrète de Django `SECRET_KEY`
et le mot de passe administrateur. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab consiste à exploiter le **module Cloud Run et la plateforme Google Cloud**, et non les fonctionnalités de recettes
de Tandoor. C'est un lab multiple en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez
les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, incluant la
  première connexion en tant qu'administrateur généré. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers
  configurer → apply → vérifier → explorer → annuler (revert).
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce
catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code
  de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Tandoor avec les valeurs par défaut, se connecter en tant qu'administrateur généré et trouver chaque ressource créée | 30–45 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Tandoor avec son propre compte de service au lieu de celui partagé par les tenants | 20–25 min | Non | Barrière (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'app, modifier `application_version` et tracer la nouvelle image et la révision produite | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, supprimer les démarrages à froid (cold starts) avec une instance chaude, et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de Tandoor | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et depuis Secret Manager, observer le déplacement automatique d'une variable nommée d'après un secret vers Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et voir ce qu'elle omet (les images de recettes) | 20–30 min | Faible | Un dump personnel à restaurer (optionnel) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40 min ou plus (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'App |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application, et voir où le serveur NFS est choisi | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Tandoor, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Voir le montage du bucket d'images de recettes, ajouter un second point de montage sans le perdre, et prouver que les images survivent à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Voir les alias `POSTGRES_*` dont dépend Tandoor et les paramètres du premier admin, et exécuter une rotation automatique de mot de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajouter un Job Cloud Run planifié, un service Cloud Run secondaire et un sidecar dans la révision, et prouver que le service secondaire n'est joignable que via le VPC | 30–40 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de Tandoor, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Restreindre le trafic entrant (ingress), router tout le trafic sortant (egress) par le VPC et différencier les trois erreurs 404 de Cloud Run | 20–30 min | Non | Aucune |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Voir quelles variables Redis le module injecte, et constater que Tandoor n'en utilise aucune | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'journalisation d'audit détaillée, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Tandoor depuis la plateforme RAD, vous connecter en tant qu'administrateur généré et localiser chaque
  ressource provisionnée, y compris le bucket qui contient les images de recettes.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en
  reconsultant le service déployé, le job, le bucket, le secret ou la politique.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Toutes les autres entrées — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées par la suite avec **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET`, `ADMIN_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les entrées indiquées par le nom du lab, puis soumettez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs marqués comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un compartiment, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'*Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au moment du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites **Revert** avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, compartiments, volumes) remplace la liste du formulaire ; par conséquent, répétez vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module demeurent, à moins que vous ne donniez à une entrée le même nom.
- **Vérification en relisant l'objet déployé.** Un apply vert prouve uniquement que Terraform s'est terminé. Chaque étape de *Verify* lit le service, le job, le compartiment, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne sont jamais affichées sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer le socle [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Tandoor (Cloud Run)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, définissez `admin_email` (Groupe 12) sur `<your-admin-email>`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme met en miroir l'image Tandoor dans Artifact Registry, crée le mot de passe de la base de données ainsi que les deux secrets Tandoor, crée le compartiment `data`, exécute le job `db-create` du socle, puis les jobs `db-init` et `create-superuser` de Tandoor (migrations et premier administrateur), et démarre le service. Sur Cloud Run, les jobs se terminent avant la création du service. Les premiers déploiements prennent environ **15 à 30 minutes**.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par rapport aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~tandoor" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~tandoor-superuser-password" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

Le socle avec les valeurs par défaut : 1 vCPU / 1 Gio, mise à l'échelle à zéro (`min_instance_count = 0`), une seule instance au maximum, facturation du processeur basée sur les requêtes, environnement d'exécution gen2, sonde de démarrage et de vivacité HTTP sur `/accounts/login/`, socket Cloud SQL monté sur `/cloudsql` et compartiment `gcs-$SERVICE-data` monté sur `/opt/recipes/mediafiles`, en plus du compartiment de sauvegarde du socle. NFS et Redis sont désactivés.

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. (ex. : 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (ex. prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID du compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (ex. : 'us-central1'). |

## Tâche 2 — Accéder au socle et le vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Tandoor est en cours d'exécution. Tandoor ne dispose pas de point de terminaison de santé non authentifié ; sa page de connexion ne s'affiche qu'une fois que Django, la base de données et les migrations sont opérationnels :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"            # expect 200
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$SERVICE_URL/"         # expect a 302 to /accounts/login/
   ```

   Ces réponses ont été mesurées sur la variante GKE (même image et configuration) le 12-09-2026 ; l'enregistrement du test Cloud Run confirme uniquement que le service a traité du trafic.

2. Vérifiez la configuration de la base de données et le montage de l'image sur la révision active :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']; e=c['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','POSTGRES_HOST','POSTGRES_DB','POSTGRES_USER','PGSSLMODE','DJANGO_SUPERUSER_USERNAME')}); \
   print([(m['name'], m['mountPath']) for m in c['containers'][0].get('volumeMounts', [])])"
   ```

   Attendu : `DB_HOST` est le répertoire des sockets Cloud SQL, tandis que `POSTGRES_HOST` — le nom que Tandoor lit réellement — est l'**IP privée** de l'instance, ce qui explique pourquoi `PGSSLMODE` est `require` ; `POSTGRES_DB` / `POSTGRES_USER` sont le nom du service avec des underscores ; un montage du volume `data` sur `/opt/recipes/mediafiles` et `/cloudsql`.

3. Connectez-vous. Le job `create-superuser` consigne `Superuser created.` (ou indique qu'il existe déjà) :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-create-superuser\"" \
     --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Superuser|completed"
   gcloud secrets versions access latest --project="$PROJECT" --secret="$ADMIN_SECRET"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que `admin` (ou votre `admin_username`) avec cette valeur. Lors de la première connexion, Tandoor vous demande de créer un *espace* (son foyer ou tenant). Modifiez immédiatement le mot de passe dans les paramètres utilisateur de Tandoor : l'URL `run.app` est publique. Une connexion ne faisait pas partie de l'enregistrement de test.

4. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~tandoor" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Ne faites pas pivoter le secret `…-tandoor-secret-key`** : il s'agit de la clé `SECRET_KEY` de Django, et une nouvelle valeur déconnecte tout le monde.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Tandoor avec son propre compte de service à moindre privilège (least privilege) au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des labels · faire passer l'identité d'exécution à un compte de service dédié · découvrir le fonctionnement de la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Temps :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés comme destinataires des alertes de surveillance. (par ex. ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Labels sous forme de paires clé-valeur appliqués à toutes les ressources créées par ce module. (par ex. &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (ID de compte de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application. Ainsi, il ne peut pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer de compte sur un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont tagués, et une stratégie de refus IAM (deny policy) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder. Le compte partagé du tenant perd ainsi son accès à l'échelle du projet à ces ressources. Nécessite dedicated_service_account_id. Le déployeur doit disposer des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources isolées de cette application lorsque fence_enabled est activé : quiconque déploie l'application, ainsi que les administrateurs d'urgence (break-glass). (par ex. ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "kitchen" } # lowercase keys/values
dedicated_service_account_id = "tandoor-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et à la création du compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois stratégies d'alerte, à des modifications de labels sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: tandoor-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~tandoor-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Tandoor still works under the new identity (secrets, database and the data bucket all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application spécifique, ce qui l'empêche de lire les identifiants d'une autre application.
- Lisez la stratégie IAM du secret pour observer l'attribution par secret :
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`.
- **Barrière (guide pas à pas en lecture seule si vous n'avez pas les rôles au niveau de l'organisation).** Avec `fence_enabled = true`, le plan commence par sonder les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **le plan échoue** en affichant un message indiquant l'autorisation manquante avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une stratégie de refus (deny policy) qui bloque tous les principals à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération lors d'une période creuse. Supprimer cette valeur ramène Tandoor sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (sa portée est limitée à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` correspond à de véritables attributions IAM sur le projet, et non à de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé lors du apply.

---


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et le versionnage de l'application, et suivre la mise à jour d'une version jusqu'à la création d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · identifier le nom qui ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"tandoor"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. (par ex. 'tandoor', 'tandoor-analytics') |
| `application_display_name` | `"Tandoor"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et dans la console Cloud Run. (par ex. 'Tandoor', 'Tandoor Analytics') |
| `application_description` | `"Tandoor recipe manager on Cloud Run"` | Oui | Brève description de l'objectif de l'application. (par ex. 'Tandoor on Cloud Run') |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image conteneur (par ex. 'latest', '2.1.0'). Tandoor publie un véritable tag 'latest'. |

**Sur ce module**, `application_version` est le tag de l'image amont `vabene1111/recipes` qui est mise en miroir et exécutée. Il détermine ainsi la version de Tandoor ; aucun build n'est réalisé. Le script de démarrage de Tandoor exécute les migrations de la nouvelle version au démarrage de la nouvelle révision.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Tandoor (lab)"                 # free text, safe to change any time
application_description  = "Tandoor lab walkthrough"
application_version      = "<a real vabene1111/recipes tag>"   # was latest — mirrors that tag, new revision
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** (update) en mode avancé. Le changement de version met en miroir le nouveau tag dans Artifact Registry et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Aucune ressource n'est détruite.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/recipes:<tag> (or @sha256 digest of it)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect the tag

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

```

`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"` répond toujours 200 et vos recettes sont toujours présentes — la base de données survit à une nouvelle révision. Non exécuté sur ce module.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et réappliquez la configuration : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute d'après le tag. Lisez plutôt le **digest** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucune nouvelle révision n'est créée.
- Effectuez une sauvegarde (Lab 7) avant de passer à une nouvelle version de Tandoor ; les migrations ne sont pas réversibles.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; une modification crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant les anciens orphelins ou en les détruisant.
- `application_name` et `tenant_id` réunis doivent respecter la limite de 63 caractères pour les noms — un contrôle effectué lors du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Tandoor"` et la description par défaut. Conservez `application_version` au niveau du nouveau tag ; revenir à une version plus ancienne de Tandoor après l'exécution de ses migrations n'est pas pris en charge.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Tandoor, supprimer les démarrages à froid (cold starts) et déployer en toute sécurité grâce au découpage du trafic (traffic splitting).

**Vous allez :** augmenter le CPU/la mémoire · garder une instance active (warm) · autoriser une deuxième instance · étiqueter et répartir le trafic entre révisions · voir quels champs d'exécution sont dynamiques (live).
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance active en permanence · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Tandoor. |
| `container_image_source` | `"prebuilt"` | **No** | Détermine l'origine de l'image de conteneur. Tandoor utilise des variables d'environnement Postgres entièrement distinctes et ne nécessite aucune construction de DSN, l'image officielle est donc utilisée directement — aucune construction personnalisée requise ; conservez 'prebuilt'. |
| `container_image` | `""` | Yes | URI complet de l'image de conteneur à déployer. Laissez vide pour utiliser la valeur par défaut du module (vabene1111/recipes, l'image officielle de Tandoor). Remplacez-la pour utiliser une image personnalisée ou une copie mise en miroir (par ex., 'us-docker.pkg.dev/my-project/my-repo/tandoor:latest'). |
| `container_build_config` | voir `variables.tf` | Yes | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Met l'image de conteneur en miroir dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de GitHub Container Registry en production. |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur (par ex., '1000m', '2000m'). |
| `memory_limit` | `"1Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. La pile Django/gunicorn (3 workers) + nginx + django-vite de Tandoor subit systématiquement des boucles de plantage par manque de mémoire (OOM-crash-loops) à 512Mi (confirmé en conditions réelles : 'Out-of-memory event detected in container' répétés, worker SIGKILL) — 1Gi est le strict minimum (par ex., '512Mi', '1Gi', '2Gi'). |
| `min_instance_count` | `0` | Yes | Nombre minimal d'instances de conteneur Cloud Run. Définissez sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero). Plage valide : 0–1000. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1–1000. |
| `container_port` | `80` | Yes | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Le serveur nginx de Tandoor (intégré dans le conteneur tout-en-un unique) écoute par défaut sur le port 80 (variable d'environnement TANDOOR_PORT). |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole standard HTTP/1.1 ou 'h2c' pour HTTP/2 cleartext. |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes autorisée par Cloud Run pour une seule requête. Plage valide : 0–3600 (par ex., 300). |
| `cpu_always_allocated` | `false` | Yes | Lorsque cette option est activée, le conteneur Cloud Run se voit allouer du CPU à tout moment (facturation always-on). Tandoor est une application simple de type requête/réponse — le scraping d'importation d'URL de recettes s'effectue de manière synchrone au sein de la requête déclenchante, et non en tant que job d'arrière-plan — le module utilise donc par défaut la facturation basée sur les requêtes (false). |
| `enable_cloudsql_volume` | `true` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix pour les connexions par socket à Cloud SQL. Le point d'entrée résout automatiquement les chemins de socket vers localhost TCP. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté (par ex., '/cloudsql'). |
| `traffic_split` | `[]` | Yes | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource du service Cloud Run. |
| `service_labels` | `{}` | Yes | Labels personnalisés appliqués spécifiquement à la ressource du service Cloud Run. |

**Remarques spécifiques au module.** `cpu_limit` et `memory_limit` sont dynamiques (ils atteignent le service via la configuration de Tandoor). `container_port` doit rester `80`, là où le serveur nginx de l'image écoute. `container_image_source` doit rester `prebuilt` : ce module ne fournit aucun Dockerfile, par conséquent `container_build_config` n'a rien à compiler et reste inutilisé tant que la source est `prebuilt`. `cpu_always_allocated` peut rester `false` : Tandoor effectue son travail au sein des requêtes (une importation d'URL s'exécute dans la requête qui la lance) et ne dispose d'aucun planificateur interne (scheduler) susceptible d'être pénalisé par la mise à l'échelle à zéro (scale-to-zero). Avoir plus d'une instance ne pose aucun problème : les sessions et les recettes sont stockées dans PostgreSQL et les images dans le compartiment partagé.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "2Gi"
min_instance_count   = 1         # no cold starts
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600       # long URL imports
service_labels       = { tier = "recipes" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '2'`, `cpu-throttling: 'true'` (basé sur les requêtes), `timeoutSeconds: 600`, ainsi que votre label et votre annotation.
Vérifiez ensuite qu'une instance reste active (warm) : attendez 20 minutes sans trafic et mesurez le temps de réponse d'une requête.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"
```

#### Pour aller plus loin {#explore-further-2}

- **Découpage du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur la précédente, avec un tag stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag dispose de sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, feront échouer le plan (plan).
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- Cloud Run gen2 nécessite au moins 512 Mio ; maintenez `memory_limit` à 1 Gio ou plus pour Tandoor.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité (uptime check) du Lab 14 ; revenir à 0 le supprime.
- Deux révisions se chevauchent lors d'un déploiement et exécutent toutes deux les migrations de Tandoor au démarrage sur la même base de données ; maintenez les fenêtres de répartition du trafic courtes lors d'un changement de version.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "1Gi"
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

La réversion crée une révision supplémentaire et arrête la facturation always-on.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Tandoor et exiger une connexion Google avant qu'un utilisateur ne puisse voir la page de connexion Tandoor.

**Vous allez :** restreindre l'ingress et observer l'erreur 404 spécifique · choisir un mode d'egress · configurer (ou simuler) IAP et voir les garde-fous au moment du plan · voir ce que `additional_cloudrun_sa_roles` octroie.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé depuis la console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Détermine quelles sources de trafic sont autorisées à atteindre le service Cloud Run (par ex., 'all', 'internal', 'internal-and-cloud-load-balancing'). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Détermine quel trafic sortant est acheminé via le réseau VPC. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Tandoor. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true (par ex., ['group:engineering@example.com']). |
| `additional_cloudrun_sa_roles` | `[]` | Yes | Rôles IAM supplémentaires à accorder au compte de service Cloud Run en plus de l'ensemble standard. |

**`additional_cloudrun_sa_roles`** ajoute des rôles au niveau du projet au compte d'exécution du service. En l'absence de `dedicated_service_account_id` (Lab 2), il s'agit du compte **partagé par le locataire (tenant-shared)** `cloudrun-sa-…`, si bien qu'un rôle accordé ici s'applique à l'ensemble des applications du locataire, et le module ne le supprime pas lorsque vous videz la liste. Tandoor ne nécessite aucun rôle supplémentaire ; n'utilisez cette option que pour une intégration que vous ajoutez vous-même.

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Pas de modification de la base de données ou du stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/accounts/login/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/accounts/login/` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion Tandoor. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique que l'agent de service IAP agit en tant invokateur et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant toute modification.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Tandoor (importations de recettes depuis d'autres sites) via Cloud NAT. Vérifiez qu'une importation fonctionne toujours.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invokateur manquante ; la page 404 de Tandoor = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le paramètre `enable_cdn` du Lab 10.
- IAP ajoute une étape de connexion en amont de Tandoor ; Tandoor continue d'exiger sa propre authentification en aval, et les clients d'API utilisant des jetons Tandoor ne peuvent plus passer.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison d'invokateur public.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · voir une variable en clair au nom d'identifiant convertie en secret · ajouter une annotation de service personnalisée et des labels de service.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration Tandoor non sensible (par ex., &#123; DISABLE_TELEMETRY = "1" &#125;). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association entre le nom de la variable d'environnement et le nom du secret Secret Manager (par ex., &#123; APP_SECRET = "tandoor-app-secret" &#125;). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez à null pour désactiver les notifications de rotation (par ex., '2592000s' pour 30 jours). |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300 (par ex., 30). |

**Sur ce module**, une valeur dans `environment_variables` remplace la valeur de configuration propre à Tandoor
pour le même nom (par exemple `ALLOWED_HOSTS`, `"*"` par défaut). Tandoor lit de nombreux paramètres depuis
l'environnement, tels que `TZ` ou `ENABLE_SIGNUP` (consultez la référence de configuration de Tandoor ; aucun
n'a été testé sur ce module). Les variables ci-dessous sont des marqueurs de lab que Tandoor ignore.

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

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant, le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et observez l'échec : les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply (ce sont des annotations système).
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à une rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30` et appliquez (apply). Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce qu'une sauvegarde de base de données omet.

**Vous allez :** modifier le planning et la rétention des sauvegardes · exécuter une sauvegarde à la demande et retrouver le fichier · voir quel fichier lit une restauration.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun ; une restauration nécessite un dump personnel dans le bucket de sauvegardes.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données s'exécute. Laissez vide pour désactiver les sauvegardes planifiées (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de stockage GCS (par ex., 7, 30). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'importation de base de données lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Utilisé uniquement lorsque enable_backup_import est à true (par ex., 'backup.sql'). |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer (par ex., 'sql', 'gz', 'tar', 'auto'). |

**Il n'y a pas d'exemple de dump pour Tandoor, et le dump ne contient pas tout.** `backup_file` nomme un fichier
situé dans `gs://gcs-$SERVICE-backups/`, et rien n'en prépare un. L'export contient la base de données
(recettes, utilisateurs, plans de repas) ; les **images** de recettes se trouvent dans `gs://gcs-$SERVICE-data` et n'y sont pas incluses.
La restauration n'a pas été exécutée sur ce module.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le planificateur et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous à voir `30 4 * * *`, une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours
(les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/`
plus anciennes que cette période et conserve les trois plus récentes), ainsi qu'un nouveau fichier de dump horodaté.

#### Pour aller plus loin {#explore-further-5}

- Copiez également les images : `gcloud storage cp -r "gs://gcs-$SERVICE-data" ./tandoor-media`.
- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration via le module (non exécutée sur ce module).** Importez un dump PostgreSQL dans le
  bucket de sauvegardes, définissez `enable_backup_import = true`, `backup_source = "gcs"`,
  `backup_file = "<that file name>"` et `backup_format = "sql"`, appliquez (apply), puis définissez
  `enable_backup_import = false` immédiatement après.

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* et l'apply échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, pas un URI. Un nom erroné fait échouer le job d'importation, et l'apply avec lui.
- Une base de données restaurée fait référence aux images par leur chemin ; restaurez également le contenu du bucket `data` correspondant.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses effets, et comprendre (ou exécuter) le pipeline de build et de promotion Cloud Deploy piloté par GitHub.

**Vous allez :** activer Binary Authorization et récupérer le paramètre depuis le service et ses éléments associés · observer une protection au moment du plan sur les options Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build à chaque push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Temps :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un identifiant d'installation d'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un trigger Cloud Build qui compile et déploie automatiquement l'application lorsqu'un code est poussé sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | GitHub Personal Access Token (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Oui | Identifiant d'installation de l'application GitHub Cloud Build. Recommandé pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le trigger Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est défini sur true. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est défini sur true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `cicd_enable_cloud_deploy` | `false` | Oui | Détermine si le trigger CI/CD Cloud Build crée des releases Google Cloud Deploy (true) ou met directement à jour le service Cloud Run (false). |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique l'exige via des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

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

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le trigger (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de l'application, ainsi qu'un nouveau build (et révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Protections.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : lorsque le trigger fonctionne, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à tout le projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image de la même manière que le chemin direct.
- Le token GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le trigger et le pipeline sont retirés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** stocker deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20–30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab en crée un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine (root) de la base de données. Utilisé uniquement lorsque enable_custom_sql_scripts est défini sur true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Cloud Run utilisé pour le montage NFS (ex. : 'nfs-data-volume'). |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour effectuer une découverte automatique ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée. L'identifiant de déploiement y est ajouté pour garantir l'unicité (ex. : 'app-nfs'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Les paramètres du serveur NFS se trouvent également dans ce groupe.** `nfs_instance_name` nomme une VM NFS existante à utiliser, `nfs_instance_base_name` est le nom de base pour celle que ce déploiement créerait si aucune n'est trouvée, et `nfs_volume_name` nomme le volume Cloud Run. Ils ne comptent que lorsque `enable_nfs = true` (Lab 11) ; Tandoor n'utilise pas NFS, vous pouvez donc conserver leurs valeurs par défaut.

#### Étape 1 — Configurer {#step-1--configure-7}

Placez deux scripts dont le second dépend du premier, de sorte qu'un mauvais ordre provoque un échec explicite :

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"          # the bucket you just created
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Crée et exécute le job (~2–3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide exécuterait silencieusement rien du tout).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- Utilisez vos propres tables, et non celles de Tandoor : les migrations Django gèrent ce schéma.
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux sur l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites apply. Supprimez le bucket préparé : `gcloud storage rm -r "gs://$SQL_BUCKET"`. La table `lab_order` reste dans la base de données.

---


---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Tandoor derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web, d'un CDN facultatif et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · atteindre Tandoor sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et par injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif (par ex., ['203.0.113.0/24']). |
| `application_domains` | `[]` | Oui | Liste de noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor a la valeur true (par ex., ['analytics.example.com']). |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver (par ex., 7). |
| `delete_untagged_images` | `true` | Oui | Lorsque cette valeur est définie sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement avec le module socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver la suppression basée sur l'âge (par ex., 30). REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement avec le module socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours (valeur de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du module socle (Foundation) ; cette étape n'a pas été relancée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Tandoor through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/accounts/login/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/accounts/login/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/accounts/login/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `recipes.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["recipes.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/accounts/login/" | grep -i location`.
- Vérifiez les accès au CDN sur une ressource statique (récupérez un chemin `/static/…` dans la source de la page de connexion) avec `curl -sI "https://$LB_HOST/static/<path>" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles du WAF mettent environ 5 à 10 minutes à se propager** après l'apply ; les sondes peuvent renvoyer 200 d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Tandoor accepte n'importe quel hôte (`ALLOWED_HOSTS = "*"`) ; connectez-vous via le nom d'hôte de l'équilibreur de charge, et non via l'URL fermée `run.app`, une fois que Cloud Armor est activé. La connexion via l'équilibreur de charge n'a pas été testée sur ce module.
- Le WAF inspecte également le texte des recettes que vous enregistrez et les URL que vous importez ; le contenu ressemblant à du SQL ou à un script peut être refusé avec une erreur 403.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** comprendre le bucket d'images de recettes monté par défaut, ajouter un second point de montage sans le perdre, et prouver que les images survivent à une nouvelle révision.

**Vous allez :** ajouter un bucket et un deuxième montage GCS Fuse à côté du montage `data` · effectuer une opération écriture-redémarrage-lecture sur le répertoire d'images · comprendre pourquoi le NFS n'est pas nécessaire.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner en même temps que le déploiement Tandoor. Tandoor ne nécessite pas de stockage de fichiers ; conservez la valeur par défaut, sauf si vous avez besoin de buckets supplémentaires. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true (par ex., '/mnt/nfs'). |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Lorsque cette valeur est définie sur true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle Chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Lorsque cette valeur est définie sur true, crée une clé KMS pour Artifact Registry et active le chiffrement au repos des images de conteneur à l'aide d'une clé gérée par le client. |

**Ce que monte la configuration par défaut.** La configuration Tandoor crée `gs://gcs-$SERVICE-data` et le monte sur `/opt/recipes/mediafiles`, ce qui correspond à `MEDIA_ROOT` dans l'élément `boot.sh` de l'image, avec `uid=0,gid=0`, car Tandoor s'exécute en tant que root. Vos entrées `gcs_volumes` sont ajoutées à ce montage. Seule une entrée nommée `data` le remplace, alors n'utilisez pas ce nom : avec un autre chemin, les images de recettes iraient sur le disque temporaire du conteneur, qui est perdu lors de la révision suivante ou lors de la mise à l'échelle à zéro (scale-to-zero). `storage_buckets` s'ajoute également aux buckets du module (fusionnés par `name_suffix`). `enable_nfs` reste `false` : Tandoor ne conserve rien sur un système de fichiers partagé, et la base de données Postgres élimine les problèmes liés à SQLite sur le stockage réseau qui poussent d'autres applications à utiliser NFS.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du module socle (Foundation) ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-data at /opt/recipes/mediafiles, gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
```

**Écriture, redémarrage et lecture sur le stockage d'images.** Dans Tandoor, ouvrez une recette et importez une photo. Vérifiez qu'elle a bien atteint le bucket, puis forcez une nouvelle révision et lisez-la :

```bash
gcloud storage ls -r "gs://gcs-$SERVICE-data/" | tail -5
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Rechargez la recette : la photo doit toujours s'afficher. (La mise à jour **Update** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.) L'importation via l'interface utilisateur n'a pas été testée sur l'une ou l'autre variante ; sur GKE, une écriture directe en tant qu'uid 0 a bien atteint le bucket.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Ne nommez pas une entrée `gcs_volumes` par `data` : cela remplacerait le montage `/opt/recipes/mediafiles`. Avec un autre chemin, les nouvelles images disparaîtront lors de la révision suivante alors que la base de données les listera toujours.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket ainsi que son contenu (`force_destroy` a par défaut la valeur true).

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Cela supprime `gcs-$SERVICE-media`. Le montage d'images propre au module est conservé.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** découvrir comment Tandoor trouve sa base de données et son premier administrateur, et faire pivoter automatiquement le mot de passe de la base de données sans interrompre Tandoor.

**Vous allez :** lire les alias `POSTGRES_*` à côté de `DB_HOST` · voir où vont les paramètres administrateur ·
activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de routage) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Tandoor requiert PostgreSQL ; conservez la valeur par défaut (ex. : 'POSTGRES_15'). |
| `application_database_name` | `"tandoor"` | Oui | Nom de la base de données à créer dans l'instance Cloud SQL (ex. : 'tandoor'). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"tandoor"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Tandoor (ex. : 'tandoor'). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe d'utilisateur de base de données généré aléatoirement. Plage valide : 16–64 caractères (ex. : 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Elle régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données contient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run (ex. : 90). |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité (ex. : 'app-sql'). |
| `db_password_env_var_name` | `"POSTGRES_PASSWORD"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données aux côtés du DB_PASSWORD standard. Tandoor lit son mot de passe Postgres dans POSTGRES_PASSWORD. |
| `db_host_env_var_name` | `"POSTGRES_HOST"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données aux côtés du DB_HOST standard. Tandoor lit son hôte Postgres dans POSTGRES_HOST. |
| `db_user_env_var_name` | `"POSTGRES_USER"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données aux côtés du DB_USER standard. Tandoor lit son utilisateur Postgres dans POSTGRES_USER. |
| `db_name_env_var_name` | `"POSTGRES_DB"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données aux côtés du DB_NAME standard. Tandoor lit le nom de sa base de données Postgres dans POSTGRES_DB. |
| `db_port_env_var_name` | `"POSTGRES_PORT"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données aux côtés du DB_PORT standard. Tandoor lit son port Postgres dans POSTGRES_PORT. |
| `service_url_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run aux côtés du CLOUDRUN_SERVICE_URL standard. Laissez vide pour n'utiliser que CLOUDRUN_SERVICE_URL. |
| `admin_username` | `"admin"` | Oui | Nom d'utilisateur du compte superutilisateur initial de Tandoor, amorcé (bootstrapped) par un job d'initialisation lors du premier déploiement (DJANGO_SUPERUSER_USERNAME). |
| `admin_email` | `"<your-admin-email>"` | Oui | Adresse e-mail du compte superutilisateur initial de Tandoor, amorcée par un job d'initialisation lors du premier déploiement (DJANGO_SUPERUSER_EMAIL). |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL. Non applicable à Tandoor (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non applicable à Tandoor (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |

**Ce qui est actif ici.**

- Les cinq paramètres `db_*_env_var_name` sont **porteurs** sur ce module : leurs valeurs par défaut
  (`POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`) sont les
  noms lus par les paramètres Django de Tandoor. Sur Cloud Run, l'alias d'hôte est l'IP privée de l'instance,
  et non le socket dans `DB_HOST`, c'est pourquoi le module définit `PGSSLMODE=require`. Modifier l'un
  d'eux laisserait Tandoor sans cette valeur, de sorte que ce lab ne les modifie pas.
  `service_url_env_var_name` (vide par défaut) ajouterait l'URL du service sous un nom de votre
  choix ; Tandoor n'en a pas besoin.
- `admin_username` et `admin_email` deviennent `DJANGO_SUPERUSER_USERNAME` et
  `DJANGO_SUPERUSER_EMAIL`, lus par le job `create-superuser`. Il ignore un nom d'utilisateur qui
  existe déjà, de sorte qu'un nom d'utilisateur modifié crée un administrateur supplémentaire plutôt de renommer le premier.
- `database_type` est déclaré pour le formulaire, mais la configuration de Tandoor fixe PostgreSQL 15.
  `application_database_name` / `application_database_user` sont inerts — la base de données et l'utilisateur
  portent le nom du service. Tandoor ne nécessite aucune extension (`enable_postgres_extensions`,
  `postgres_extensions`), et `enable_mysql_plugins` / `mysql_plugins` ne s'appliquent pas.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, le service de routage (dispatcher), le déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The aliases Tandoor reads, next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|POSTGRES_|PGSSLMODE|DJANGO_SUPERUSER"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais à `POSTGRES_HOST = <private IP>` (égal
à `DB_IP`), `PGSSLMODE = require` et `POSTGRES_PASSWORD` en tant que référence secrète.

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"     # 200
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version `ENABLED` avec la précédente
`DISABLED` (conservée pour le retour arrière). Les instances lisent le mot de passe au démarrage, donc pour prouver qu'une instance *fraîche*
utilise le nouveau mot de passe, forcez-en une : appliquez un **Update** avec une modification inoffensive (ex. :
`environment_variables = { ROTATION_CHECK = "1" }`) et rechargez la page de connexion — elle ne s'affiche
qu'avec une connexion à la base de données fonctionnelle.

#### Pour aller plus loin {#explore-further-10}

- Définissez `application_database_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît
  (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `POSTGRES_DB`
  reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau
  mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données contient toujours l'ancien
  mot de passe. Réparez en réexécutant le job de base de données idempotent :
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
- Ne modifiez pas les valeurs par défaut `db_*_env_var_name` ; Tandoor cesserait de trouver sa base de données.
- L'adresse par défaut `admin_email` est une adresse de mise en correspondance (placeholder) dans le module ; définissez la vôtre avant le premier déploiement.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le routeur, le déclencheur et le compte
de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter des traitements en parallèle du service principal (un job planifié, un service Cloud Run jumeau et un sidecar intégré à la révision) et démontrer comment joindre le service jumeau.

**Vous allez :** ajouter un job déclenché par Cloud Scheduler · déployer un service jumeau et voir son URL injectée · ajouter un conteneur sidecar · prouver que le service jumeau est joignable depuis l'intérieur du VPC.
**Durée :** 30 à 40 min · **Coût :** faible (un service supplémentaire, passage à zéro) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. Tandoor initialise son schéma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. |
| `cron_jobs` | `[]` | Oui | Liste des tâches récurrentes planifiées déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Oui | Liste de services Cloud Run additionnels déployés aux côtés de l'application principale. |

**Les init jobs se trouvent dans ce groupe sur ce module.** La configuration de Tandoor en exécute deux :
`db-init` (image `postgres:15-alpine`, script `create-db-and-user.sh`) crée le rôle et
la base de données, et `create-superuser` (l'image Tandoor, script `create-superuser.sh`, après `db-init`)
mappe les variables `DB_*` de la plateforme sur les noms `POSTGRES_*`, exécute `manage.py migrate` et
crée l'administrateur si ce nom d'utilisateur n'existe pas encore. Vos propres
`initialization_jobs` s'exécutent à côté ; seul un job portant l'un de ces noms remplace celui intégré. Ce lab
les laisse de côté et ajoute des traitements à côté du service.

#### Étape 1 — Configurer {#step-1--configure-11}

Obtenez d'abord la forme future de l'URL du service jumeau : c'est `https://$SERVICE-api-$PROJECT_NUMBER.$REGION.run.app`. Affichez-la et collez-la dans le cron job ci-dessous :

```bash
echo "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"
```

```hcl
additional_services = [{
  name  = "api"                 # becomes service $SERVICE-api, URL injected as API_URL
  image = "nginx:alpine"
  port  = 80
}]

additional_containers = [{
  name    = "sidecar"           # runs inside the main revision
  image   = "curlimages/curl:8.11.1"
  command = ["sh", "-c"]
  args    = ["while true; do sleep 3600; done"]
}]

cron_jobs = [{
  name     = "sibling-probe"    # job $SERVICE-sibling-probe, trigger $SERVICE-sibling-probe-trigger
  schedule = "0 3 * * *"        # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  # %%{ escapes HCL's template syntax; curl receives %{http_code}
  args     = ["curl -sS -o /dev/null -w 'SIBLING_HTTP=%%{http_code}\\n' --max-time 30 <sibling-url-from-above> || echo SIBLING_UNREACHABLE"]
}]

vpc_egress_setting = "ALL_TRAFFIC"   # Group 15 — REQUIRED for the internal-only sibling to be reachable (see Watch out for)
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Crée le service jumeau, le cron job et son déclencheur de planification, ainsi qu'une nouvelle révision à deux conteneurs du service principal (~4–6 min).

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The sibling service exists with internal-only ingress
gcloud run services describe "$SERVICE-api" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "ingress"

# Its URL was injected into the main container
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers)" | grep -A1 API_URL

# The main revision now has two containers
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[].name)"

# Scheduler trigger and job
gcloud scheduler jobs describe "$SERVICE-sibling-probe-trigger" --project="$PROJECT" --location="$REGION" \
  --format="value(schedule,state)"                    # expect 0 3 * * *   ENABLED

# Run the job now and read its result
gcloud run jobs execute "$SERVICE-sibling-probe" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-sibling-probe\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"     # expect SIBLING_HTTP=200
```

Depuis votre station de travail, le service jumeau n'est **pas** joignable — il est réservé à un usage interne : `curl -s -o /dev/null -w "%{http_code}\n" "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"` renvoie 404.

#### Pour aller plus loin {#explore-further-11}

- Définissez `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` (la valeur par défaut), ré-appliquez et relancez le job : il affiche désormais `SIBLING_HTTP=404`. L'URL injectée est le nom d'hôte public `run.app` du service jumeau ; par conséquent, avec l'accès sortant par plages privées, l'appel n'entre jamais dans le VPC et le service jumeau interne le rejette.
- Définissez `paused = true` sur le cron job et confirmez que l'état du planificateur devient `PAUSED` tandis que le job reste exécutable manuellement.

#### Points de vigilance {#watch-out-for-11}

- Les init jobs (exécutés à chaque apply, avant le service) se trouvent également dans ce groupe — voir la note ci-dessus. Les cron jobs s'exécutent selon un calendrier et ne bloquent jamais l'apply.
- `additional_services` héritent de `cpu_always_allocated` ; avec un processeur toujours actif (always-on), ils ont besoin d'au moins 1000m/512Mi (les valeurs par défaut).
- Dans les chaînes HCL, `%{` initie une directive de modèle — protégez-la en écrivant `%%{`.
- Un sidecar avec `mount_nfs = true` monte le partage à **son propre** emplacement `nfs_mount_path` (par défaut `/data/db`), et non au chemin du conteneur principal.

#### Rétablir {#revert-11}

```hcl
additional_services   = []
additional_containers = []
cron_jobs             = []
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
```

Le service jumeau, le job et le déclencheur sont supprimés, et la révision principale revient à un seul conteneur.

---


---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** découvrir quels paramètres de sonde sont actifs sur ce module, configurer un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter et ajuster les sondes actives · créer un test de disponibilité sur `/accounts/login/` ·
ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. Tandoor ne possède pas de point de terminaison de santé dédié sans authentification, donc /accounts/login/ (la vue de connexion publique de Django) est utilisé — elle ne s'affiche qu'après l'établissement de la connectivité avec Postgres et la réussite des migrations. Exemple : &#123; enabled = true, type = "HTTP", path = "/accounts/login/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Utilise une vérification TCP par défaut — un hoquet transitoire de la base de données ne doit pas faire osciller une instance qui a déjà validé la sonde de démarrage. Exemple : &#123; enabled = true, type = "TCP", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run transmise à Tandoor_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/accounts/login/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run transmise à Tandoor_Common. Cloud Run rejette purement et simplement les sondes de vivacité de type TCP (« Cloud Run currently does not support TCP socket in liveness probe » — le TCP y est réservé à la sonde de démarrage) ; cette sonde utilise donc le protocole HTTP sur la page de connexion publique. Exemple : &#123; enabled = true, type = "HTTP", path = "/accounts/login/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** Sur ce module, les sondes de la révision proviennent de `startup_probe`
et `liveness_probe`, via la configuration Tandoor. Toutes deux sont en HTTP sur `/accounts/login/`,
la page de connexion publique de Django, qui ne s'affiche qu'une fois PostgreSQL joignable et les migrations
exécutées (Cloud Run n'accepte pas de sonde de vivacité TCP). `startup_probe_config` et
`health_check_config` ne sont **pas utilisées**, quelles que soient leurs descriptions.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/accounts/login/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "tandoor-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/accounts/login/"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte,
et déploie une nouvelle révision suite à la modification des sondes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur
`/accounts/login/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une
politique `$SERVICE-tandoor-request-volume`.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et ré-appliquez : le test de disponibilité est supprimé. C'est intentionnel — un
  test ciblant un service à mise à l'échelle à zéro le signalera soit comme arrêté pendant qu'il dort, soit le maintiendra actif en arrière-plan tout en le facturant silencieusement comme toujours actif.
- Modifiez `startup_probe_config` ou `health_check_config` et observez l'absence de changement sur la révision.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas une sonde ou un test de disponibilité vers `/` : il répond par une redirection 302. N'utilisez pas `/healthz` pour un test de
  disponibilité : l'infrastructure front-end de Cloud Run répond elle-même sur ce chemin.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/accounts/login/"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

### Lab 15 — Accès et réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** contrôler qui peut accéder au service et comment il se connecte à l'extérieur, et interpréter correctement les erreurs 404 de Cloud Run.

**Ce que vous allez faire :** restreindre l'ingress au réseau interne et observer la page 404 correspondante · acheminer tout l'egress par le VPC · associer explicitement le réseau par son nom · découvrir les trois formes d'erreurs 404.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_name` | `""` | Yes | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |

#### Étape 1 — Configurer {#step-1--configure-13}

Recherchez le réseau utilisé actuellement par le service, puis associez-le explicitement et restreignez l'ingress :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -A3 network-interfaces
```

```hcl
ingress_settings   = "internal"                  # no direct internet access
vpc_egress_setting = "ALL_TRAFFIC"               # all outbound traffic through the VPC
network_name       = "<services-gcp-network>"    # the network shown above, e.g. vpc-network-<tenant-prefix>
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Met à jour l'ingress du service et crée une nouvelle révision pour la modification de l'egress ou du réseau (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "ingress|vpc-access-egress|network-interfaces" -A2
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"     # expect 404
curl -s "$SERVICE_URL/accounts/login/" | grep -o "<title>[^<]*</title>"     # expect <title>404 Page not found</title>
```

Trois types d'erreurs 404 se présentent comme une « 404 sans logs de conteneur » – le titre permet de les différencier :

| Titre | Signification | Correctif |
|---|---|---|
| `404 Not Found` (la page de l'application) | Le chemin n'existe pas dans l'application | Utiliser un chemin existant |
| `Error 404 (Not Found)!!1` (la page de Google) | Absence de `run.invoker` pour l'appelant, ou chemin géré par le front-end (`/healthz`) | Vérifier `gcloud run services get-iam-policy` ; éviter d'exposer `/healthz` en externe |
| `404 Page not found` | L'ingress a rejeté la requête (interne uniquement) | Émettre la requête depuis l'intérieur du VPC ou assouplir `ingress_settings` |

#### Pour aller plus loin {#explore-further-13}

- Avec un ingress de type `internal`, ajoutez le job de sonde du Lab 13 pointant vers `$SERVICE_URL/accounts/login/` : depuis l'intérieur du VPC avec l'egress `ALL_TRAFFIC`, il obtient un code 200.
- Avec `ALL_TRAFFIC`, les imports de recettes Tandoor provenant d'autres sites sortent par le Cloud NAT du VPC.

#### Points de vigilance {#watch-out-for-13}

- `PRIVATE_RANGES_ONLY` envoie les appels vers des adresses *publiques* – y compris l'URL `run.app` d'un autre service – directement vers l'internet, en contournant le VPC. Les cibles internes uniquement les rejettent alors (Lab 13).
- `ALL_TRAFFIC` modifie l'adresse IP sortante de l'application pour utiliser celle du Cloud NAT du VPC.
- Associer `network_name` à un réseau autre que `Services_GCP` désactive la découverte de la base de données partagée et du serveur NFS, et le plan échoue si l'application en a besoin.

#### Rétablir {#revert-13}

```hcl
ingress_settings   = "all"
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
network_name       = ""
```

---


---

### Lab 16 — Cache Redis (Groupe 16) {#lab-16--redis-cache-group-16}

> **Objectif :** observer précisément les informations transmises par le module à l'application concernant Redis, et voir l'impact de la définition d'un mot de passe.

**Ce que vous allez faire :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

**Tandoor ignore ces variables.** La configuration de Tandoor ne lit aucun paramètre Redis, de sorte que
`enable_redis` ajoute uniquement les variables `REDIS_*` à la révision. Étant donné que Tandoor n'écrit rien dans
Redis, la mise en garde relative au service Redis partagé entre locataires, qui s'applique à d'autres modules, ne s'applique pas ici.
`redis_auth` ne figure pas sur le formulaire de ce module.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Active la configuration de Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Tandoor ne requiert pas Redis ; laissez sur false sauf si vous intégrez une instance Redis externe. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est à true (par ex., '10.0.0.5'). |
| `redis_port` | `"6379"` | Yes | Injecté en tant que `REDIS_PORT`. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Une nouvelle révision incluant les variables Redis (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| on | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_URL` |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide – vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-14}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte de repli.

#### Points de vigilance {#watch-out-for-14}

- `redis_port` et `redis_auth` décrivent le serveur mais ne le modifient pas. Des valeurs erronées entraînent l'échec de connexion de l'application, bien que le déploiement réussisse.
- Définissez `enable_redis = false` pour Tandoor ; `/accounts/login/` répond un code 200 dans les deux cas.

#### Rétablir {#revert-14}

```hcl
enable_redis = false
redis_port   = "6379"
```

Les variables `REDIS_*` disparaissent lors de la révision suivante.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a bien été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ, DATA_WRITE et ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui – les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin des droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier requiert `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite aucun élément externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide (par ex., ['10.0.0.0/16']). |
| `vpc_sc_dry_run` | `true` | Yes | Lorsque cette option est activée, les violations VPC-SC sont enregistrées dans les logs mais ne sont pas bloquées – recommandé pour un déploiement initial. |
| `organization_id` | `""` | Yes | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active les journaux d'audit Cloud (Cloud Audit Logs) détaillés pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit néanmoins.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Si VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **même si vous avez défini `enable_vpc_sc = true`** – le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-15}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de logs (Logs Explorer) – elle n'existe que si la journalisation d'audit est activée.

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


---

## Task 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** en cas de divergence entre les identifiants et la base de données (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` s'exécutent également à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée est généralement accessible uniquement via IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveiller les quotas régionaux.** Un service permanent (always-on) consomme du quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout en continuant de signaler `Ready`.

---

## Task 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et consultez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU / de la mémoire. Le module crée des politiques d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Politiques (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journalisation (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Résolution des problèmes et débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de démarrage (startup probe) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 15) — la page 404 de l'application, la page 404 de Google (absence de `run.invoker` ou d'un chemin géré par le frontal comme `/healthz`), ou la page 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Échec de la page de connexion alors que la révision est prête :** vérifiez les valeurs `POSTGRES_*` et `PGSSLMODE=require` sur la révision (Task 2, étape 2), et assurez-vous que `create-superuser` est bien complété.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant touché `database_password_length` indique que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Service frère inaccessible (`additional_services` depuis l'intérieur) :** `404` sont réservés à un usage interne et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 13).
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` via le frontal ; utilisez `/accounts/login/` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Images de recettes manquantes après un redémarrage :** confirmez que `/opt/recipes/mediafiles` est toujours monté à partir du bucket `data` (Lab 11) — une entrée `gcs_volumes` personnelle nommée `data` avec un autre chemin le remplace.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour devenir effectives après l'apply (Lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces vérifications s'activent avant toute modification (Labs 2, 5 et 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / erreurs d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière activée, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de CPU Cloud Run régional est saturé par les services permanents ; réduisez les autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait « oublier » le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, la base Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments qui ne sont pas détenus par le module — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Le bucket SQL que vous avez créé et les fichiers `.sql` locaux | `gcloud storage rm -r "gs://$SQL_BUCKET"` ; supprimez les fichiers localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 5 | Un rôle supplémentaire accordé au compte `cloudrun-sa-…` **partagé** via `additional_cloudrun_sa_roles` | `gcloud projects remove-iam-policy-binding` |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartenant à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — patientez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Tandoor {#tandoor-specific-notes}

- **Jour 2 — images de recettes.** Elles se trouvent dans `gs://gcs-$SERVICE-data`. Ne nommez pas une entrée `gcs_volumes` `data` (Lab 11), et sauvegardez le bucket en même temps que la base de données (Lab 7).
- **Jour 2 — mises à niveau.** Remplacez `application_version` par un vrai tag `vabene1111/recipes` (Lab 3) ; le script de démarrage migre la base de données. Effectuez d'abord un export.
- **Jour 2 — le mot de passe administrateur.** C'est la valeur secrète `…-superuser-password` tant que vous ne la modifiez pas dans Tandoor ; le job `create-superuser` ne réinitialise jamais un utilisateur existant.
- **Résolution des problèmes — échec de `create-superuser`.** Lisez ses logs (Tâche 2, étape 3) ; il attend `db-init` et exécute les migrations avant de créer l'utilisateur, de sorte qu'un problème de base de données ou SSL apparaît d'abord à cet endroit.
- **Résolution des problèmes — première page lente après une période d'inactivité.** Le service passe à zéro par défaut ; la première requête démarre une instance. Utilisez `min_instance_count = 1` (Lab 4) si cela a de l'importance.
- **Nettoyage.** La suppression du déploiement supprime la base de données et le bucket `data` (créé avec `force_destroy`), de sorte que chaque recette et image disparaît avec eux. Exportez les deux au préalable si vous en avez besoin.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. Ne pas modifier, sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affichée dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Table explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation du déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés correspondent 1:1 aux noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester false pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | voir `40` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si true, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour le rendre répertorié publiquement dans le catalogue ; false le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources préalables intégrées. |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs chargés de fournir le support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service à emprunter lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex., 'deployer@my-project.iam.gserviceaccount.com'). |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | voir `[]` | Oui | Conteneurs SIDECAR intégrés au pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole non HTTP/loopback que le service Cloud Run ne peut pas acheminer d'un service à l'autre, par ex. un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à nfs_mount_path, par ex. pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (optionnel `cpu_request`, `mem_request`). |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se suspendre jusqu'au délai d'attente externe du build. Définissez-le au moins sur les multiples du délai d'attente de la tâche du job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | voir `{}` | Oui | ID de secrets Secret Manager auxquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | voir `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH enabled), définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que cette valeur est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois définie, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL que la plateforme compose. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

## Vue d'ensemble {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Tandoor sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et dimensionnement | Dimensionner le CPU/la mémoire, supprimer les démarrages à froid avec une instance chaude et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant Tandoor |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement simples et Secret Manager, observer le déplacement automatique d'une variable nommée d'après un identifiant vers Secret Manager, et étiqueter/annoter le service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir ce qu'elle omet (images de recettes) |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application, et voir où le serveur NFS est choisi |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Tandoor, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Voir le montage du bucket d'images de recettes, ajouter un deuxième montage sans le perdre, et prouver que les images survivent à une nouvelle révision |
| Lab 12 — Backend de base de données | Voir les alias `POSTGRES_*` dont dépend Tandoor et les paramètres du premier administrateur, et exécuter une rotation automatique de mot de passe de bout en bout |
| Lab 13 — Jobs Cron, services additionnels et sidecars | Ajouter un job Cloud Run planifié, un service Cloud Run sémelé et un sidecar intégré à la révision, et prouver que le service associé n'est joignable que par le VPC |
| Lab 14 — Observabilité et santé | Ajuster les sondes de Tandoor, créer un test de disponibilité et une politique d'alerte personnalisée |
| Lab 15 — Accès et réseau | Restreindre l'ingress, acheminer tout l'egress par le VPC et différencier les trois codes 404 de Cloud Run |
| Lab 16 — Cache Redis | Voir quelles variables Redis le module injecte, et que Tandoor n'en utilise aucune |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé |
