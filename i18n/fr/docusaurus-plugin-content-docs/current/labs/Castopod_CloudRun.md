---
title: "Castopod sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Castopod sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Castopod_CloudRun.md @ ce7fdd13 sha256:bc105fd97d2e -->

# Castopod sur Cloud Run — Guide de lab {#castopod-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Castopod_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 50 minutes, la majeure partie consistant à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 45 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

Castopod est une plateforme d'hébergement de podcasts open source construite sur PHP (CodeIgniter 4) et MySQL. Le module **Castopod on Cloud Run** la déploie en tant que service Cloud Run v2 (gen2) à l'écoute sur le port 8080, adossé à Cloud SQL pour MySQL 8.0 via une IP privée TCP. Il s'agit d'une fine surcouche : les éléments spécifiques à Castopod proviennent de la configuration de l'application Castopod partagée — une image personnalisée construite à partir de `castopod/castopod` (`latest` est épinglé à la version 1.15.5) dont le point d'entrée écrit la connexion à la base de données et l'URL de base publique dans le fichier `.env` de Castopod, prépare le répertoire des médias, exécute `php spark migrate --all`, crée le premier administrateur, puis passe le relais au point d'entrée amont ; le job `db-init` qui crée la base de données et l'utilisateur ; et deux secrets générés, `CP_ANALYTICS_SALT` et le mot de passe de l'administrateur. L'audio des épisodes, les illustrations et les autres fichiers téléchargés résident sous `/var/www/html/public/media`, que le module monte depuis le serveur NFS partagé afin qu'ils survivent aux redémarrages. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de podcast de Castopod. C'est un lab multiple en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observation, dépannage, suppression (Tâches 3–6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Castopod avec les valeurs par défaut, vous connecter en tant qu'administrateur et trouver toutes les ressources créées | 30–40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Castopod avec son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Clôture (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage, épingler `application_version` et tracer la nouvelle image et la nouvelle révision, et voir quels paramètres PHP ce module ignore | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid pour les auditeurs de podcasts, et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de Castopod | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et provenant de Secret Manager, voir une variable nommée d'après un secret être déplacée automatiquement dans Secret Manager, et attribuer des libellés et des annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et voir quel fichier une restauration lit réellement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40 min+ (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts MySQL ordonnés dans un bucket et faire en sorte que le module les exécute sur la base de données Castopod | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Castopod, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Prouver que le répertoire des médias de Castopod se trouve sur NFS et survit à une nouvelle révision, et voir le bucket sur lequel rien ne se monte | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données MySQL et les identifiants de Castopod, voir quels paramètres les nomment réellement, et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation enchaîné et un job planifié qui rapporte la taille du répertoire des médias | 25 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Castopod, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir quelles variables Redis atteignent la révision et pourquoi Castopod conserve tout de même son cache de fichiers | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Castopod depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service déployé, le job, le bucket, le secret ou la politique.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanné et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris tout ce qui se trouve dans les labs de fonctionnalités — sont modifiés ultérieurement à l'aide du bouton **Update** (Mettre à jour) sur la page du déploiement après avoir coché la case **Enable advanced mode** (Activer le mode avancé), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les saisies selon les noms du lab, puis validez. L'update exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms des champs correspondent aux noms des variables.
- **Update-safe vs not.** Les champs signalés comme update-safe (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent sciemment de soumettre une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). L'update échoue au moment du *plan* avec une erreur mentionnant la variable et rien n'est modifié — c'est le mécanisme de sécurité qui fonctionne.
- **One lab at a time.** Appliquez, vérifiez, puis faites un **Revert** avant de démarrer le lab suivant — sauf si un lab indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres saisies précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Verify by reading the deployed object back.** Un apply réussi (vert) prouve seulement que Terraform a terminé. Chaque étape *Verify* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués proprement sans rien faire ; la relecture est le seul signal fiable.
- **Group 0 variables are never shown on the form** — elles sont définies par la plateforme ou par un module wrapper. Consultez l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Castopod (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut, et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous fournissez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme construit l'image Castopod dans Cloud Build, crée le mot de passe de la base de données, le secret analytics-salt et le mot de passe de l'administrateur, exécute le job `db-init` (qui crée la base de données MySQL et l'utilisateur), puis démarre le service. Au premier démarrage, le point d'entrée exécute les migrations de base de données de Castopod et crée l'administrateur avant que le serveur web n'écoute. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la construction de l'image représentent l'essentiel du temps ; ces deux étapes sont ignorées lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~castopod" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 2 Go, mise à l'échelle à zéro (`min_instance_count = 0`), un seul instance au maximum, une sonde de démarrage TCP sur le port 8080 et une sonde de vivacité HTTP sur `/`, MySQL sur l'IP privée de l'instance (`enable_cloudsql_volume = false`), le partage NFS monté sur `/var/www/html/public/media`, et trois buckets : `gcs-$SERVICE-data` (l'entrée `storage_buckets` par défaut), `gcs-$SERVICE-media` (provenant de la configuration de Castopod) et le bucket `gcs-$SERVICE-backups` du socle.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé pour le nommage des ressources. Partagé par tous les modules déployés pour le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex., prod, dev, t1) — la limite est imposée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée en secours lorsque la découverte réseau ne parvient pas à déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond et trouvez l'URL que Castopod utilise pour ses propres liens :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$SERVICE_URL/"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('CP_BASEURL','CP_CACHE_HANDLER','CP_DATABASE_PORT','DB_HOST','DB_NAME','DB_USER','CP_ANALYTICS_SALT')})"
   ```

   `CP_BASEURL` correspond à `https://<service>-<project-number>.<region>.run.app`, que le wrapper calcule de sorte que les liens de flux et de médias pointent vers le service ; sa forme peut différer de `$SERVICE_URL` tout en atteignant le même service — utilisez la forme `CP_BASEURL` dans le navigateur. `DB_HOST` est l'IP privée Cloud SQL ; `DB_NAME`/`DB_USER` sont les noms que le socle a créés à partir du nom du service, et non `castopod`. Le point d'entrée copie ces éléments dans la configuration `.env` de Castopod.

2. **Connectez-vous en tant qu'administrateur.** Le module a créé le compte avant que le site ne soit accessible, il n'y a donc pas d'assistant d'installation. Lisez le mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~castopod AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `CP_BASEURL` suivi de `/cp-admin`, connectez-vous avec l'e-mail indiqué dans `admin_email` (par défaut `admin@example.com`) et ce mot de passe, puis modifiez le mot de passe.

3. Confirmez que les pages d'installation sont fermées et découvrez ce que la baseline a créé d'autre :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/cp-install"     # 404
   gcloud secrets list --project="$PROJECT" --filter="name~castopod" --format="value(name)"
   # the DB password plus …-castopod-analytics-salt and …-castopod-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

4. Créez un podcast et téléchargez un épisode court depuis l'interface d'administration. Les flux RSS publics et les téléchargements de médias expliquent pourquoi `ingress_settings = "all"` constitue la valeur par défaut. (Le test du 11-09-2026 n'a pas pu mener à bien la création d'un podcast avec ses images synthétiques — Castopod exige une illustration de couverture carrée d'au moins 1 400 px — cette étape n'en est donc pas tirée mot pour mot.)

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter Castopod avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · faire basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le seul rôle de propriétaire (Owner) d'un projet ne suffit pas à l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs bénéficiant d'un accès IAM au projet et ajoutés en tant que destinataires des alertes et notifications de surveillance. (par ex., ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. À utiliser pour faire respecter les politiques de marquage organisationnelles telles que le centre de coûts, l'environnement ou l'appartenance à une équipe. (par ex., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (l'ID de ce compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié ne reçoit que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le fait de basculer un déploiement en cours peut perturber une application qui s'appuyait sur les attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (IAM deny policy) permet uniquement à son propre compte de service et aux administrateurs de barrière (fence_administrators) d'y accéder, de sorte que le compte partagé du locataire perd son accès à l'échelle du projet sur ces éléments. Nécessite dedicated_service_account_id. L'utilisateur qui déploie a besoin des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources protégées de cette application lorsque fence_enabled est activé : quiconque la déploie, et les administrateurs de secours (break-glass). (par ex., ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "podcasts" } # lowercase keys/values
dedicated_service_account_id = "castopod-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: castopod-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~castopod-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Castopod still starts under the new identity (secrets, DB and NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # the same status as in Task 2
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du locataire : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet pour tous les secrets de toutes les applications du locataire ; le compte dédié est limité aux secrets de cette application, ce qui l'empêche de lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour observer l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Fence (visite guidée en lecture seule si vous ne disposez pas des rôles au niveau de l'organisation).** Avec `fence_enabled = true`, le plan commence par sonder les autorisations de l'identité qui effectue le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est absent, **l'opération échoue au moment du plan** avec un message nommant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job ainsi que le service ; effectuez cette opération pendant une période calme. Vider ce champ replace Castopod sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (le compte est propre à l'application) ; le compte partagé du locataire ne l'est pas.
- `support_users` correspondent à de véritables attributions IAM sur le projet, et non pas de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

La réversion du compte crée une nouvelle révision s'exécutant sous l'identité du compte partagé ; le compte dédié est supprimé par l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de Castopod, tracer un changement de version jusqu'à une nouvelle image et une nouvelle révision, et savoir quels paramètres de ce groupe n'ont aucun effet.

**Vous allez :** définir le nom d'affichage · épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer que les limites PHP et `description` ne sont pas appliquées.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** le composant `support_users` du lab 2 permet d'exister au tableau de bord de surveillance, c'est là que le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `application_name` | `"castopod"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace (ex. : « castopod », « castopod-prod »). |
| `display_name` | `"Castopod"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme, la console Cloud Run et les tableaux de bord de surveillance (ex. : « Castopod », « Castopod Production »). |
| `description` | `"Castopod podcast hosting on Cloud Run"` | Oui | Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme (ex. : « Gestion des assets Castopod sur Cloud Run »). Non affiché dans le formulaire : ce paramètre n'a aucun effet et n'apparaît nulle part. |
| `application_version` | `"latest"` | Oui | Tag d'image pour l'image de base castopod/castopod et version de suivi du déploiement. À modifier pour déployer une autre version (ex. : « latest », « version-v24.10 »). |
| `php_memory_limit` | `"512M"` | Oui | Mémoire maximale qu'une requête de page Castopod peut utiliser. Doit être inférieure à la mémoire du conteneur (memory_limit) (ex. : « 256M », « 512M », « 1G »). |
| `upload_max_filesize` | `"512M"` | Oui | Épisode ou image unique le plus grand pouvant être téléchargé vers Castopod. Ne doit pas dépasser post_max_size. Sur Cloud Run, Google refuse toute requête supérieure à 32 Mo, une valeur plus élevée n'a donc aucun effet ici (ex. : « 64M », « 100M »). |
| `post_max_size` | `"512M"` | Oui | Requête de téléchargement globale la plus grande, avec tous ses fichiers. Ne doit pas être inférieure à upload_max_filesize. Sur Cloud Run, Google refuse toute requête supérieure à 32 Mo, une valeur plus élevée n'a donc aucun effet ici (ex. : « 64M », « 100M »). |
| `admin_email` | `"admin@example.com"` | **Non** | Adresse e-mail de connexion du premier administrateur, créé avec un mot de passe généré (Secret Manager, sortie `admin_password_secret`). Utilisé uniquement tant que le site ne compte aucun utilisateur (ex. : « admin@example.com »). |

**Ce que fait réellement chaque paramètre de ce module.**

- `display_name` est actif : il nomme le tableau de bord de surveillance.
- `application_version` est le tag `castopod/castopod` à partir duquel l'image est construite ; `latest` est épinglé à 1.15.5 pour des builds reproductibles, et toute autre valeur est transmise telle quelle.
- `description` n'est **pas utilisé** : la configuration de Castopod ne définit aucune description pour le service.
- `php_memory_limit`, `upload_max_filesize` et `post_max_size` définissent les limites PHP dans le conteneur. Le plan refuse un `upload_max_filesize` supérieur à `post_max_size`. Sur Cloud Run, Google refuse toute requête supérieure à 32 Mo, peu importe ce que disent ces paramètres.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Castopod (lab)"          # free text, safe to change any time
application_version = "<a Castopod release>"    # a castopod/castopod tag; was "latest" (= 1.15.5)
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Le changement de version exécute Cloud Build (environ 5 minutes) et crée une nouvelle révision ; lors de son premier démarrage, le point d'entrée exécute les éventuelles nouvelles migrations Castopod. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Castopod (lab)"
```

Attendez-vous à une nouvelle image, une nouvelle révision à 100 % et au renommage du tableau de bord (lorsque le paramètre `support_users` du lab 2 est défini). Vos podcasts sont toujours là : les lignes se trouvent dans Cloud SQL et les médias sur NFS.

#### Pour aller plus loin {#explore-further-1}

- Définissez `upload_max_filesize = "256M"` avec `post_max_size = "64M"` et lisez l'erreur au moment du plan.
- Avec des valeurs valides (`"256M"` pour les deux), faites un apply et vérifiez l'environnement de la révision : `PHP_UPLOAD_MAX_FILE_SIZE` et `PHP_POST_MAX_SIZE` les contiennent.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un nouveau service, une nouvelle base de données, un nouveau répertoire NFS et de nouveaux secrets, tout en abandonnant les anciens.
- Les migrations de Castopod ne se font pas en sens inverse ; effectuez une sauvegarde (lab 7) avant de modifier la version.

#### Rétablir {#revert-1}

```hcl
display_name        = "Castopod"
application_version = "latest"
```

Le retour à `latest` déclenche un autre build.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Castopod, supprimer les démarrages à froid pour les auditeurs et déployer en toute sécurité avec le fractionnement du trafic.

**Vous allez :** augmenter le CPU et la mémoire · conserver une instance active · étiqueter et répartir le trafic entre les révisions · voir quels champs d'exécution sont actifs.
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance facturée en continu · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur de l'application Castopod. Utile pour les déploiements par étapes ou les flux de travail axés sur l'infrastructure. |
| `container_image_source` | `"custom"` | **Non** | Détermine la provenance de l'image du conteneur. Castopod se déploie en tant que build « personnalisé » (custom) : une image légère construite FROM castopod/castopod qui greffe un wrapper de point d'entrée de plateforme via Cloud Build (ex. : « prebuilt » ou « custom »). |
| `container_image` | `""` | Oui | URI complet de l'image de conteneur à déployer. Laissez vide pour utiliser le build personnalisé du module (FROM castopod/castopod au tag application_version). Ne remplacez l'URI par une image personnalisée que si vous créez la vôtre (ex. : « castopod/castopod:1.15.5 »). |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (ex. : « 1000m » = 1 vCPU). Castopod avec MySQL nécessite un minimum de 1 vCPU ; augmentez cette valeur pour les sites à fort trafic ou nécessitant un traitement lourd par des plugins (ex. : « 1000m », « 2000m »). |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi. Castopod (PHP 8.x) nécessite un minimum de 512Mi ; 2Gi est recommandé pour les sites de production dotés de plugins de mise en cache et de grandes bibliothèques de médias (ex. : « 2Gi », « 4Gi »). |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité à tout moment. Définissez sur 1 pour garantir que Castopod est toujours disponible sans délai de démarrage à froid. Définissez sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero) afin d'économiser des coûts dans les environnements hors production (ex. : 1). |
| `cpu_always_allocated` | `false` | Oui | Conserver le CPU entre les requêtes (facturation basée sur l'instance). Nécessaire pour les tâches exécutées par l'application sans requête : planificateurs, workers de files d'attente, jobs temporisés. Par défaut `false` : CPU uniquement lors du traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Limitez à 1, sauf si le stockage multimédia partagé (GCS/NFS) prend explicitement en charge les déploiements multi-instances (ex. : 1). |
| `container_port` | `8080` | Oui | Port TCP sur lequel l'application Castopod écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Le serveur FrankenPHP/Caddy de Castopod écoute sur le port 8080 (ex. : 8080). |
| `container_resources` | `null` | Oui | Limites structurées de ressources CPU et mémoire pour le conteneur. Lorsqu'il est défini, ce paramètre prime sur cpu_limit et memory_limit. Utile pour spécifier des requêtes de ressources en plus des limites pour un planificateur plus précis. Laissez à null pour utiliser directement cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "2Gi" }. |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` associé à l'un ou l'autre est rejeté lors du plan. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour qu'une requête unique se termine avant de renvoyer un délai d'attente (timeout) 504. À augmenter pour les opérations de longue durée telles que les importations CSV volumineuses ou les mises à jour en masse d'assets. Plage valide : 0 à 3600 (ex. : 300). |
| `enable_cloudsql_volume` | `false` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix (au chemin cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL MySQL. Requis lorsque Castopod se connecte à Cloud SQL via un chemin de socket. Ne désactivez que si vous vous connectez via TCP avec une IP directe. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration Cloud Run avancée non exposée en tant qu'attribut Terraform direct (ex. : &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }). |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués spécifiquement à la ressource de service Cloud Run. S'ajoutent à resource_labels et peuvent être utilisés pour l'imputation des coûts par service ou le regroupement opérationnel (ex. : &#123; category = "production", tier = "cms" }). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. La configuration de la base de données de l'application doit référencer ce chemin lors de l'utilisation de connexions par socket. Utilisé uniquement lorsque enable_cloudsql_volume est à true (ex. : « /cloudsql »). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez « http1 » pour le protocole HTTP/1.1 standard (valeur par défaut pour la plupart des applications) ou « h2c » pour HTTP/2 en clair lorsque l'application le prend en charge (ex. : « http1 » ou « h2c »). |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des récupérations (pull) dans les environnements de production. À désactiver uniquement si l'image est déjà disponible dans un registre privé. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements bleu-vert ou par canari. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la dernière révision. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |

**Remarques spécifiques au module.** `container_port` doit rester `8080`, là où l'image Castopod dessert les requêtes. Conservez `container_image_source = "custom"` : le point d'entrée du module est celui qui écrit les paramètres de base de données dans le fichier `.env` de Castopod. `enable_cloudsql_volume` est défini à `false` à des fins spécifiques — le client MySQL de Castopod se connecte via TCP à l'adresse IP privée de l'instance. `max_instance_count = 1` est la valeur par défaut car le cache de fichiers de Castopod est propre à chaque instance.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit          = "2000m"
memory_limit       = "4Gi"
min_instance_count = 1         # listeners fetching a feed or an episode get no cold start
timeout_seconds    = 600       # long media uploads
service_labels     = { tier = "podcasts" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à la création d'une nouvelle révision. Durée : environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|timeoutSeconds|tier:"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`, `timeoutSeconds: 600` et votre label.

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / déploiement canari.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente tout en maintenant 90 % sur la précédente :

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `--format="yaml(status.traffic)"`. Castopod génère ses liens à partir de `CP_BASEURL`, de sorte que les pages ouvertes via l'URL d'un tag renvoient vers l'URL principale.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- L'augmentation de `max_instance_count` au-delà de 1 n'a pas été testée sur ce module : chaque instance conserve son propre cache de fichiers (`CP_CACHE_HANDLER=file`).
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du lab 14.

#### Rétablir {#revert-2}

```hcl
cpu_limit          = "1000m"
memory_limit       = "2Gi"
min_instance_count = 0
timeout_seconds    = 300
traffic_split      = []
service_labels     = {}
```

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Castopod et exiger une connexion Google avant quiconque ne puisse voir Castopod.

**Vous allez :** restreindre l'accès entrant (ingress) et observer la distincte erreur 404 · choisir un mode d'accès sortant (egress) · lire (ou appliquer) IAP et voir les barrières de sécurité au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé sur la dernière valeur lorsque Cloud Armor/CDN est actif (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs puissent accéder à l'application Castopod. Utilise l'intégration IAP native de Cloud Run — aucun répartiteur de charge (load balancer) requis. Utile pour restreindre l'accès administrateur aux seuls utilisateurs autorisés. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder à l'application via IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'group:name@example.com'. Préféré aux utilisateurs individuels pour la gestion des accès au niveau de l'équipe. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. (par ex., ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'accès entrant (aucun prérequis externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Aucune nouvelle modification de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` répond comme il l'a fait à la tâche 2.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` non authentifié
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à Castopod.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` affiche
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Barrières de sécurité, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Castopod accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Castopod (SMTP, fediverse)
  via Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = accès entrant interne ; la page `Error 404 (Not Found)!!1` de Google = permission invoker manquante ; la page 404 propre à Castopod = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le paramètre `enable_cdn` du Lab 10.
- IAP ajoute une connexion en amont de Castopod ; Castopod nécessite toujours sa propre connexion en aval.
- **IAP bloque également les flux publics et les téléchargements d'épisodes.** Les applications de podcast ne peuvent pas passer une authentification Google, l'IAP convient donc à une instance privée ou de pré-production (staging), et non à un podcast public.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison invoker publique.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · voir une variable en clair nommée comme un identifiant être convertie en secret · ajouter une annotation de service personnalisée et des étiquettes (labels) de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution (runtime). À utiliser pour la configuration Castopod non sensible telle que les paramètres MAIL_* ou les indicateurs de fonctionnalités (feature flags). Pour les valeurs sensibles telles que les mots de passe de base de données ou les clés d'authentification, utilisez plutôt secret_environment_variables. (par ex., &#123; WORDPRESS_DEBUG = "false", WP_MEMORY_LIMIT = "512M" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution ; le texte clair n'est jamais stocké dans l'état Terraform. (par ex., &#123; WORDPRESS_DB_PASSWORD = "wp-db-password", WORDPRESS_AUTH_KEY = "wp-auth-key" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de procéder aux opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. À augmenter si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0 à 300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est due. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |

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

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets, et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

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

Castopod ignore les variables `LAB_*` et `API_KEY` ; elles illustrent uniquement le mécanisme. Les paramètres Castopod réels (ses variables `CP_*`, telles que les paramètres de messagerie) vont dans ces mêmes deux maps.

La valeur de `LAB_PASSWORD` n'apparait plus nulle part dans la description du service — seule une référence secrète y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'erreur — les secrets référencés doivent exister avant le déploiement.
- Changez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le paramètre `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes MySQL, en lancer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter un export à la demande et retrouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression cron définissant l'exécution du job automatisé de sauvegarde de la base de données et du partage NFS. Utilise le format cron standard Unix en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, les plus anciennes sont supprimées et les trois plus récentes sont conservées. Il ne s'agit pas d'une règle de cycle de vie de bucket. |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'import de base de données ponctuel lors du déploiement. Lorsqu'elle est définie sur true, le module exécute un job Cloud Run pour restaurer le fichier de sauvegarde spécifié par backup_file à partir de la source définie dans backup_source. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **No** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'import. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' pour importer depuis l'ID d'un fichier Google Drive. GCS est recommandé en production pour de meilleures sécurité et performances. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_uri` | `""` | **No** | Inutilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension du fichier (GCS uniquement). Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est défini sur true. (ex. 'sql', 'gz', 'tar', 'auto') |

**`backup_uri` est inutilisé.** L'import lit le fichier nommé dans `backup_file` dans le formulaire (par défaut `backup.sql`) depuis `gs://gcs-$SERVICE-backups/` ; rien ne prépare ce fichier pour Castopod, vous devez donc d'abord importer votre dump sous ce nom (voir *Explore further*). L'export couvre **uniquement la base de données** : les fichiers audio des épisodes et les visuels se trouvent sur le partage NFS (Lab 11), et non dans le dump.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Wordpress_CloudRun`* ([lab WordPress](Wordpress_CloudRun.md)), le module de référence MySQL, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette période et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'export.

#### Pour aller plus loin {#explore-further-5}

- Déclenchez plutôt le chemin planifié : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration via le module (non exécuté sur ce module).** Importez un dump MySQL comme `gs://gcs-$SERVICE-backups/backup.sql`, puis définissez `enable_backup_import = true` (avec `backup_source = "gcs"`, `backup_format = "sql"`) et appliquez ; remettez-le à `false` par la suite. Le même fichier n'est pas restauré deux fois : une note dans le bucket de sauvegardes l'en empêche. La restauration écrase la base de données en cours d'exécution.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais de lui-même les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Restaurez les données dans un nouveau site. Pour remplacer intentionnellement les données, accordez l'autorisation ponctuelle nommée par l'erreur ; tout ce qui a été enregistré depuis la sauvegarde sera alors perdu. Le même fichier n'est pas restauré deux fois : une note dans le bucket de sauvegardes l'en empêche. Définissez `enable_backup_import = false` une fois la restauration effectuée.
- Une restauration de base de données sans les médias correspondants sur le NFS laissera des épisodes dont les fichiers sont manquants.
- Activer `enable_backup_import` sans avoir préalablement importé `backup.sql` donne lieu à un job d'import sans aucun fichier à lire.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire pour le service, voir ce qu'elle fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses dépendances · voir une vérification au moment du plan sur les bascules Cloud Deploy · *(external)* connecter un dépôt GitHub et lancer un build sur un push · *(external)* promouvoir une release de dev vers staging, puis prod.
**Durée :** 20 min (autorisation binaire) / 40 min ou plus (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (scopes `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Crée une connexion GitHub Cloud Build v2 et un déclencheur (trigger) de push. Nécessite `github_repository_url` (vérification au moment du plan) et un jeton ou un jeton stocké existant. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est défini sur true. Pour le générer : Paramètres GitHub (GitHub Settings) → Developer settings → Personal access tokens → Generate new token (classic). Scopes requis : repo, admin:repo_hook, workflow, read:user, user:email, read:org. S'exclut mutuellement avec github_app_installation_id. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build, utilisé comme alternative à un jeton d'accès personnel pour s'authentifier auprès de GitHub. Pour le trouver : Paramètres GitHub (GitHub Settings) → Applications → Configure Google Cloud Build → copiez l'ID depuis l'URL (ex. .../installations/12345678). S'exclut mutuellement avec github_token. Préféré pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **No** | Fait basculer le pipeline CI/CD des déploiements Cloud Build directs vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Permet une livraison progressive contrôlée avec des approbations facultatives entre les étapes. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy déployant automatiquement sur dev ; la promotion vers staging et prod s'effectue via la console Cloud ou la commande 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et un service Cloud Run associé. Les noms des étapes deviennent des noms de profil Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est défini sur true. Pipeline par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendez-vous à un déclencheur dont le nom contient votre locataire et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Gardiens (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : tous deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela est défini dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, y compris pour les retours arrière.
- Cloud Deploy constitue un **deuxième chemin d'exécution** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement pré-construit Cloud Deploy met en miroir son image de la même manière que le chemin direct.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Personnalisation et SQL (Group 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts MySQL ordonnés sur la base de données de Castopod dans le cadre d'un déploiement.

**Ce que vous allez faire :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts. Ce lab utilise le bucket par défaut `gcs-$SERVICE-data` du module, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'il fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS sur la base de données de l'application après le provisionnement. Utile pour les migrations de bases de données Castopod, la création de tables personnalisées ou le chargement de données initiales. Configurez le bucket source et le chemin à l'aide de custom_sql_scripts_bucket et custom_sql_scripts_path. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est défini sur true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe du chemin d'accès dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est défini sur true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root au lieu de l'utilisateur de la base de données de l'application. À activer uniquement lorsque les scripts nécessitent des privilèges élevés, tels que la création d'utilisateurs, l'installation de plugins ou la modification du schéma système MySQL. Utilisé uniquement lorsque enable_custom_sql_scripts est défini sur true. |
| `nfs_instance_name` | `""` | **Non** | Cible une VM NFS spécifique au lieu de l'auto-détection. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** font également partie de ce groupe. Ils permettent de choisir le serveur NFS qui héberge les médias de Castopod : une VM existante par son nom, ou le nom de base pour celle que ce déploiement crée lorsqu'aucune n'est trouvée. Laissez les deux champs vides sur un socle `Services_GCP`, qui fournit le serveur. Les modifier sur un déploiement en cours redirige le montage des médias vers un autre serveur, qui ne contient pas vos fichiers.

#### Étape 1 — Configurer {#step-1--configure-7}

Les scripts utilisent leur propre table et ne touchent pas aux tables de Castopod (préfixées par `cp_`) :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id INT AUTO_INCREMENT PRIMARY KEY, note VARCHAR(100));\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                                        > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-data/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-data"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sql/"
custom_sql_scripts_use_root = false                  # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job `$SERVICE-custom-sql` (environ 2 à 3 minutes) ; l'apply échoue si un script échoue.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Wordpress_CloudRun`* ([lab WordPress](Wordpress_CloudRun.md)), le module de référence MySQL, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=40 --format="value(textPayload)" | grep -E "Found|Executing|✓|✗|ERROR"
```

Attendez-vous à voir `Found 2 SQL script(s)`, puis `01-create.sql` avant `02-insert.sql`, chacun suivi de `✓ Script … executed successfully` — les marqueurs enregistrés par le test WordPress pour le même job.

#### Pour aller plus loin {#explore-further-7}

- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait silencieusement rien).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job est exécuté — écrivez des scripts idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables propres de Castopod de cette manière : ses migrations gèrent ce schéma.
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux sur l'instance au sein d'une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false`, effacez le bucket et le chemin, puis faites un apply. Supprimez les fichiers mis en stage : `gcloud storage rm "gs://gcs-$SERVICE-data/sql/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, Domaines & Artifact Registry (Group 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Castopod derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'applications web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Ce que vous allez faire :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à Castopod sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Temps :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert mondiale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS dont vous contrôlez la gestion.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'il fait |
|---|---|---|---|
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial pour mettre en cache les ressources statiques et les réponses API sur les serveurs en edge de Google. Réduit la latence pour les utilisateurs finaux et déleste le service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Agit comme un filet de sécurité — les images dépassant ce nombre peuvent être supprimées par d'autres politiques de nettoyage, mais ne sont pas supprimées indépendamment. S'applique uniquement au dépôt créé en mode intégré et est limité aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag (couches orphelines et artefacts de build intermédiaires) du dépôt Artifact Registry créé en mode intégré. N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même dépôt ne sont pas touchées. (ex. : true) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré. Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées du dépôt Artifact Registry créé en mode intégré. Les images dont le nombre est inférieur au maximum défini dans max_images_to_retain sont toujours conservées, quel que soit leur âge. N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même dépôt ne sont pas touchées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré. Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `enable_cloud_armor` | `false` | **Non** | Active une politique de sécurité de pare-feu d'applications web (WAF) Cloud Armor placée devant un équilibreur de charge HTTPS mondial. Offre une protection contre les menaces du Top 10 de l'OWASP, une atténuation des attaques DDoS et des contrôles de listes d'autorisation/de blocage d'adresses IP. Lorsqu'elle est activée, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages d'adresses IP CIDR autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour autoriser les plages d'IP d'un bureau ou d'un VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (politique de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Castopod through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                # Castopod answers
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le débit, et les deux URL de sondes renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `podcasts.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["podcasts.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN sur une ressource statique ou un fichier d'épisode public (copiez son URL depuis la page) à l'aide de `curl -sI "<asset-url>" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé provoque l'échec du plan ; essayez pour voir la protection en action.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF mettent environ 5 à 10 minutes à se propager** après l'apply ; les sondes peuvent renvoyer 200 jusque-là. Patientez avant d'en conclure que la politique ne fonctionne pas.
- **Castopod construit ses liens à partir de `CP_BASEURL`, qui correspond à l'URL `run.app` que ce lab ferme.** Les liens de flux, de médias et d'administration continuent d'y pointer et renvoient une erreur 404 via l'accès entrant fermé. Le module ne propose aucun paramètre dans le formulaire pour modifier `CP_BASEURL` ; le configurer via `environment_variables` (Lab 6) pour le faire pointer vers `https://$LB_HOST` est la méthode à tester, mais elle n'a pas été testée sur ce module. N'activez pas cette option sur un podcast en production avant qu'elle ne l'ait été.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le rétablissement supprime l'équilibreur de charge, la politique, le certificat et l'adresse IP, et remet l'accès entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** prouver que le répertoire de médias de Castopod se trouve sur le partage NFS et survit à une nouvelle révision, et découvrir à quoi servent (et ne servent pas) les buckets du module.

**Vous allez :** confirmer le montage NFS sur le véritable chemin des médias de Castopod · y écrire un fichier à partir d'un job, forcer une nouvelle révision et le relire · trouver le bucket de médias qu'aucun élément ne monte.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** aucun ; les options CMEK créent un trousseau de clés et des clés KMS, et n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Interrupteur principal pour `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au nom du projet et de l'application), une classe de stockage, le versioning, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est défini sur true. Exemple : [&#123; name_suffix = "uploads", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. Requis pour que Castopod conserve les images d'actifs, signatures, codes-barres et autres fichiers téléchargés lors des redémarrages de conteneurs. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/var/www/html/public/media"` | **Non** | Par défaut /var/www/html/public/media — le répertoire dans lequel Castopod écrit réellement les couvertures, bannières et fichiers audio d'épisodes téléchargés. C'est la VRAIE racine de l'application CodeIgniter dans cette image (celle contenant `spark`) ; l'ancien chemin par défaut /var/lib/castopod était un chemin que l'application ne touche jamais, de sorte que le partage était monté proprement, restait vide, et chaque téléchargement allait vers le système de fichiers du conteneur à la place — vérifié en direct : le NFS sur /var/lib/castopod contenait 0 fichier tandis que l'arborescence média propre de Castopod (persons/, podcasts/, site/) reposait sur la superposition. Contrairement à la plupart des modules ici, le partage n'est PAS couplé à Redis (aucun REDIS_HOST n'est défini), il était donc véritablement inutilisé. entrypoint.sh réensemence les sous-répertoires de médias après le montage, car un volume frais masque ceux fournis par l'image. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "wp-uploads", bucket_name = "my-wp-uploads", mount_path = "/var/www/html/wp-content/uploads", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés CMEK du projet / `storage-key` s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où cela modifie l'état KMS du projet. |

**Où Castopod conserve ses données.** Des lignes dans MySQL ; des médias téléchargés (audio d'épisodes, illustrations de couverture, images de personnes) sous `/var/www/html/public/media`, ce qui correspond exactement à l'endroit où `nfs_mount_path` monte le partage. Le point d'entrée recrée les dossiers `persons`, `podcasts` et `site` de Castopod à cet endroit et les attribue à l'utilisateur `www-data`, car un partage fraîchement monté est vide et masque les dossiers livrés avec l'image. Le **bucket `gcs-$SERVICE-media`** déclaré par la configuration de Castopod est créé mais **n'est monté nulle part** ; Castopod ne l'utilise pas, et n'utilise pas non plus le bucket `gcs-$SERVICE-data` par défaut.

#### Étape 1 — Configurer {#step-1--configure-9}

Rien à modifier pour la vérification de base. Pour voir à quoi ressemblerait un montage GCS Fuse, vous pouvez ajouter le bucket de médias en tant que montage en lecture seule sur un chemin séparé — jamais sur le chemin des médias lui-même :

```hcl
gcs_volumes = [
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Uniquement si vous avez ajouté le montage : **Update** (Mettre à jour) ; une nouvelle révision est déployée avec le volume supplémentaire (~3-5 min).

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "mountPath|server:|path:|bucketName"
# expect the NFS volume at /var/www/html/public/media (and /mnt/gcs-media if you added it)
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# gcs-$SERVICE-data, gcs-$SERVICE-media, gcs-$SERVICE-backups
```

**Écriture-redémarrage-lecture sur le répertoire de médias.** Téléchargez un épisode ou une couverture de podcast dans l'interface d'administration de Castopod (Tâche 2), notez son URL, puis forcez une nouvelle révision et récupérez-la à nouveau :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s -o /dev/null -w "%{http_code}\n" "<the media file's URL>"     # still 200
```

Le fichier réside sur le partage, il survit donc à chaque révision et à la mise à l'échelle à zéro (scale-to-zero). (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.) Cette vérification exacte a été exécutée sur la variante GKE le 11-09-2026 ; la variante Cloud Run possède le même chemin de montage mais n'a pas été retestée après le correctif.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez pas `enable_nfs` et ne déplacez pas `nfs_mount_path`.** Les téléchargements atterriraient sur le propre disque de l'instance et disparaîtraient lors de la révision suivante ou de la mise à l'échelle à zéro — c'est le défaut corrigé le 11-09-2026.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy` est défini sur true par défaut). Transmettre la liste **remplace** l'entrée `data` par défaut.

#### Revenir en arrière {#revert-9}

```hcl
gcs_volumes = []
```

---

### Lab 12 — Base de données backend (Group 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données MySQL de Castopod, voir quels paramètres la nomment réellement et faire pivoter son mot de passe automatiquement sans perturber Castopod.

**Vous allez :** lire l'hôte, le nom et l'utilisateur de la base de données à partir de la révision · confirmer quelles variables sont inertes · activer la rotation automatique des mot de passe et l'exécuter de bout en bout.
**Durée :** 30 à 40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Utilisez 'MYSQL' ou 'MYSQL_8_0' pour des déploiements avec version épinglée, ou 'NONE' pour ignorer le provisionnement de la base de données. |
| `db_name` | `"castopod"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL MySQL. Injecté dans Castopod en tant que variable d'environnement DB_DATABASE (ex. : 'castopod', 'castopod_prod'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"castopod"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Castopod. Injecté dans l'application en tant que variable d'environnement DB_USERNAME (ex. : 'castopod', 'castopod_svc'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16-64). La modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir *Points de vigilance*. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation des mots de passe de base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données pivote selon la programmation définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour prendre en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte (ex. : 90). |

**`db_name` et `db_user` ne nomment rien.** Leurs descriptions indiquent qu'ils sont injectés sous les noms `DB_DATABASE` et `DB_USERNAME`. Le socle crée toujours la base de données et l'utilisateur avec des noms dérivés du nom du service et les injecte en tant que `DB_NAME` et `DB_USER` ; le point d'entrée de Castopod les écrit dans son `.env` sous forme de `database.default.*`. Laissez les deux sur leurs valeurs par défaut. Les variables d'alias `DB_*` de ce groupe sont transférées et fonctionnent, mais Castopod n'en a pas besoin.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (Mettre à jour). Ajoute le job de rotation, un service de répartition, un déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Wordpress_CloudRun`* ([lab WordPress](Wordpress_CloudRun.md)), le module de référence MySQL, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à ce que `DB_HOST` = l'IP privée Cloud SQL, que `DB_NAME` et `DB_USER` soient égaux au nom du service avec des traits de soulignement, et que `DB_PASSWORD` soit une référence de secret. Effectuez maintenant la rotation :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une nouvelle version `ENABLED` et à ce que la précédente devienne `DISABLED`. Le point d'entrée écrit le mot de passe dans `.env` au démarrage, forcez donc une instance fraîche (une **Update** avec une modification inoffensive telle que `environment_variables = { ROTATION_CHECK = "1" }`), puis connectez-vous à l'administration de Castopod : cela permet de lire la base de données avec le nouveau mot de passe.

#### Pour aller plus loin {#explore-further-9}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe tandis que la base de données conserve l'ancien. Récupérez la situation en réexécutant le job de base de données idempotent (`gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`) ; utilisez la rotation pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** Castopod prend en charge MySQL ; le job `db-init` et le point d'entrée du module sont conçus pour lui.
- Conservez `enable_cloudsql_volume = false` (Lab 4) : le point d'entrée attend un hôte TCP.

#### Revenir en arrière {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le mécanisme de rotation est supprimé ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajoutez vos propres jobs uniques et récurrents autour de Castopod en plus du job intégré `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié qui
signale la taille du répertoire media · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les utilisations courantes incluent la configuration de la base de données et la configuration initiale. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "db-init", image = "mysql:8.0-debian", execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le planning au format cron, les limites de ressources et les montages de volumes NFS ou GCS optionnels. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "wp-backup", schedule = "0 2 * * *", image = "wordpress:latest", command = ["wp", "db", "export"] }]. |

Le seul job par défaut du module est `db-init`, qui crée la base de données MySQL et l'utilisateur ; les
propres migrations de Castopod s'exécutent dans le point d'entrée au démarrage du service, et non dans un job.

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
  name = "media-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /var/www/html/public/media && ls /var/www/html/public/media"]
  mount_nfs = true
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-media-size` et son déclencheur scheduler, puis exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs run "$SERVICE-media-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-media-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"       # a size, then persons podcasts site
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne, et l'exécution cron manuelle liste les dossiers
media de Castopod depuis le partage NFS.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en même temps que** le job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- `script_path` est relatif au répertoire du module, tel qu'indiqué.
- Un job qui a besoin du partage doit définir `mount_nfs = true` ; il est monté au même
  emplacement `nfs_mount_path` que le service.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512 Mio.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre comment les sondes de Castopod sont configurées, obtenir un test de disponibilité qui vous envoie une alerte, et ajouter votre propre alerte de métrique.

**Vous allez :** lire les sondes en direct · voir quelles variables de sonde sont dynamiques · créer un test de disponibilité ·
ajouter une alerte de volume de requêtes.
**Temps :** 20 min · **Coût :** faible (une instance toujours active est requise — voir ci-dessous) · **Prérequis :**
`min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Cloud Run, qui détermine quand le conteneur Castopod est prêt à recevoir du trafic après son démarrage. Cloud Run n'acheminera pas de requêtes vers l'instance tant que cette sonde n'aura pas réussi. Castopod nécessite un failure_threshold généreux pour permettre la connexion à la base de données et les migrations CodeIgniter au premier démarrage. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run, qui vérifie périodiquement si le conteneur Castopod en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Utilise la page d'accueil non authentifiée de Castopod (/) qui renvoie 200 une fois démarré. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application Castopod à partir de plusieurs emplacements mondiaux. Déclenche une alerte si l'endpoint devient injoignable. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (valeur par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont dynamiques.** `startup_probe` et `liveness_probe` atteignent le service ;
`startup_probe_config` et `health_check_config` ne sont **pas utilisés**. La sonde de démarrage est de type **TCP** sur
le port 8080, autorisant jusqu'à 20 échecs espacés de 15 secondes pour les migrations du premier démarrage. La
sonde de vivacité est HTTP `/` avec un délai initial de 300 secondes, un délai d'attente (timeout) de 60 secondes et une
période de 60 secondes. La description de la variable indique que `/` renvoie 200 une fois que Castopod a démarré ; ce lab
ne cite aucune mesure de cette valeur.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "castopod-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (quand `support_users` est défini) et votre politique d'alerte.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécute sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|failureThreshold|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : un `startupProbe` avec `tcpSocket`, un `livenessProbe` avec `httpGet` sur `/`, un test de
disponibilité `$SERVICE-uptime-check` sur `/` et une politique `$SERVICE-castopod-request-volume`. Surveillez le
test dans **Monitoring → Uptime checks** pendant quelques minutes : si `/` ne répond pas 200, il échoue,
et le test nécessite un chemin qui y parvient.

#### Pour aller plus loin {#explore-further-10}

- Définissez `min_instance_count = 0` et réappliquez (apply) : le test de disponibilité est supprimé — un test ciblant un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est hors ligne pendant qu'il dort, soit le maintient éveillé.

#### Points de vigilance {#watch-out-for-12}

- Ne raccourcissez pas le délai initial de la sonde de vivacité : lors d'un premier démarrage, les migrations s'exécutent avant que le serveur web n'écoute, et un échec précoce de la vivacité redémarre le conteneur en plein milieu de la migration.
- Ne pointez pas un test de disponibilité vers `/healthz` : l'interface front-end de Cloud Run répond elle-même à ce chemin.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir quelles variables Redis parviennent à la révision de Castopod, et pourquoi elles ne modifient pas le cache de Castopod.

**Vous allez :** activer Redis et lire les variables `REDIS_*` de la révision · confirmer le gestionnaire de cache.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** `enable_nfs = true` (la valeur par défaut) ou `redis_host`, car l'hôte Redis par défaut est le serveur NFS.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis comme backend de cache d'objets pour Castopod. Lorsque cette valeur est vraie, configurez redis_host et redis_port pour pointer vers votre instance Redis. Recommandé pour les déploiements de production afin de réduire la charge sur la base de données et d'améliorer les temps de chargement des pages grâce à la mise en cache persistante des objets. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Castopod pour la mise en cache des objets. Requis lorsque enable_redis est vrai. Laissez vide pour utiliser la configuration Redis par défaut. Remplacez par un hôte Redis externe tel qu'une instance Memorystore (par ex., « 10.0.0.5 », « redis.example.internal »). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. Castopod l'utilise pour se connecter aux opérations de cache d'objets (par ex., « 6379 »). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH), définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform ; restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Ce que Castopod fait avec Redis ici : rien.** La configuration de Castopod définit toujours
`CP_CACHE_HANDLER=file`, de sorte que Castopod conserve son cache de fichiers peu importe ce que dit ce groupe. Activer Redis ajoute `REDIS_HOST`/`REDIS_PORT` (ainsi que `REDIS_URL` ou `REDIS_AUTH` du socle) à la révision, que Castopod ne lit pas. L'affirmation de la description de la variable selon laquelle cela active un cache d'objets n'est pas confirmée par le code.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Une nouvelle révision. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS|CP_CACHE_HANDLER"
```

Attendez-vous à voir `REDIS_HOST` (l'IP du serveur NFS), `REDIS_PORT` `6379`, et `CP_CACHE_HANDLER` toujours
`file`.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20–30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsque cette valeur est vraie, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, ce qui empêche l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | CIDR pour le niveau d'accès réseau ; vide = découverte des sous-réseaux du VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` jusqu'à ce que les logs soient propres. |
| `organization_id` | `""` | Oui | ID d'organisation numérique ; requis pour les projets nichés dans des dossiers. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs en mode détaillé pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de ADMIN_WRITE par défaut. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des logs et les coûts de stockage Cloud Logging associés. |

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

**Mise à jour** (~3–5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-11}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP est absente des niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer les administrateurs hors de la console.

#### Rétablir {#revert-14}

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

2. **Mettez à l'échelle (scale)** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module détient la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après une modification de la longueur du mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` se réexécutent également à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** pour l'inspection ou la maintenance. L'instance partagée n'a généralement qu'une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveillez les quotas régionaux.** Un service actif en permanence (always-on) monopolise le quota de vCPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (monitoring)** — ouvrez le tableau de bord Cloud Run du service et consultez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des stratégies d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et consultez Alertes (Alerting) → Stratégies (Policies).

3. **Piste d'audit (audit trail)** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus probables. Ce sont des diagnostics au niveau de la plateforme qui ne changent pas selon la charge de travail déployée dans le conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux à la recherche d'erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais paramètre `container_port` ou une sonde de démarrage (startup probe) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — page 404 de l'application, 404 de Google (absence de `run.invoker` ou d'un chemin géré par le frontal comme `/healthz`), ou 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant modifié `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit correspond aux nouvelles tentatives sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **L'application a perdu son URL Redis :** définir `redis_auth` supprime `REDIS_URL` (Lab 21).
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` via le frontal ; utilisez un chemin desservi par l'application (Lab 14). Aucun test de disponibilité : le service passe à zéro instance (scale to zero).
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec un test écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin semble sain mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour être effectives après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections s'activent avant toute modification (Labs 5, 2, 10).
- **Échec du build d'image ou de la mise en miroir :** consultez l'historique de Cloud Build pour trouver le journal du build en échec sous Cloud Build → Historique (History).
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière activée, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux au démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est épuisé par les services permanents ; réduisez les autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements (Deployments)**, ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Supprimer** / **Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**, depuis la même boîte de dialogue de suppression) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le service Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / écran de consentement | ne peut pas être supprimé ; sans effet |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies dans le bucket partagent le sort du bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur (serverless) du service — attendez 20 à 30 minutes et relancez la **Suppression** (**Delete**).

---

### Notes propres à Castopod pour les tâches 3 à 6 {#castopod-specific-notes-for-tasks-36}

- **Le conteneur s'arrête avec `[admin-first] ERROR`.** Le point d'entrée (entrypoint) n'a pas pu s'assurer que le site dispose d'un administrateur, ou n'a pas pu fermer les pages d'installation, et n'ouvre donc pas le site. La raison se trouve dans les lignes de journal situées juste au-dessus, généralement liées à la connexion à la base de données.
- **Mise à niveau de Castopod.** Épinglez `application_version` à une version (Lab 3). L'image est reconstruite et le point d'entrée exécute `php spark migrate --all` lors du premier démarrage de la nouvelle révision. Effectuez d'abord une sauvegarde (Lab 7) et conservez les médias NFS avec celle-ci.
- **Sauvegardez les médias ainsi que la base de données.** Le job d'exportation ne sauvegarde que MySQL ; les fichiers audio des épisodes et les illustrations se trouvent sur le partage NFS, dans le répertoire du service.
- **La révision ne devient jamais prête, ou l'application ne peut pas joindre MySQL.** Lisez les journaux de la révision pour trouver les lignes du point d'entrée relatives à la base de données ; vérifiez que `DB_HOST` est bien l'IP privée et que `db-init` a réussi.
- **Les liens pointent vers le mauvais hôte.** Castopod génère les liens à partir de `CP_BASEURL` (Task 2, étape 1).
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données Castopod ainsi que le répertoire NFS du service : tous les podcasts, épisodes et fichiers importés seront perdus. Exportez d'abord (Lab 7) et copiez les médias hors du partage si vous pensez en avoir besoin.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais dans le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf personnalisation du module. (ex. : « Castopod : Deploy the Castopod podcast hosting platform on Google Cloud with managed Cloud SQL (MySQL 8.0), secure networking, and auto-scaling. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. (ex. : 'https://docs.radmodules.dev/docs/modules/Castopod_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour déterminer quels indicateurs create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester faux pour le parcours de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est celle que reçoit tout déploiement automatisé ; basculer vers Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et ne doit jamais être demandé de manière autonome par une chaîne de dépendances automatisée. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (ex. : ["Cloud Run", "Cloud SQL (MySQL 8.0)", "Secret Manager"]) |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (ex. : 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si vrai, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définir à true pour le rendre public dans le catalogue ; false le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au stade du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez à false pour permettre un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage strict. Utilisé uniquement lorsque enable_binary_authorization est true et que Services_GCP n'a pas préconfiguré la politique. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions servant activement du trafic ne sont jamais supprimées. Définissez à 0 pour désactiver le nettoyage. (ex. : 7) Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole autre que HTTP/loopback que la communication de service à service Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous forme de `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est strictement interne (internal-only). |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom lisible par l'homme pour l'interface de la plateforme et les tableaux de bord. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit lui-même `gs://gcs-$SERVICE-backups/<file>`. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Idem ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Oui | Sonde de vivacité (liveness probe) ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30) secondes. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'une exécution de job d'initialisation ou de configuration de base de données se termine avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur le produit du délai d'attente de la tâche du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (renforcement de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement d'App_CloudRun de manière autonome n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se rattacher ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (données géospatiales), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement d'App_CloudRun de manière autonome n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne modifie donc pas ce paramètre. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cibler une instance spécifique au lieu de recourir à la découverte. |
| `startup_probe_config` | voir `variables.tf` | Oui | Barrière (gate) avant qu'une instance ne recoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de Castopod avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Changement du nom d'affichage, épinglage de `application_version`, suivi de la nouvelle image et de la nouvelle révision, et observation des paramètres PHP ignorés par ce module |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement du processeur et de la mémoire, suppression des démarrages à froid (cold starts) pour les auditeurs de podcasts, et répartition du trafic entre les révisions |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout d'une authentification Google en amont de Castopod |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation du déplacement automatique d'une variable nommée de type identifiant vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammation de la sauvegarde de la base de données, exécution d'une sauvegarde à la demande, et identification du fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la politique associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparation de scripts MySQL ordonnés dans un bucket et exécution de ceux-ci par le module sur la base de données Castopod |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Association de Castopod à un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Vérification que le répertoire média de Castopod se trouve sur NFS et persiste après une nouvelle révision, et identification du bucket qui ne monte rien |
| Lab 12 — Back-end de base de données | Localisation de la base de données MySQL et des identifiants de Castopod, observation des paramètres qui les nomment réellement, et exécution de bout en bout d'une rotation automatique de mot de passe |
| Lab 13 — Jobs et tâches planifiées | Ajout de votre propre job d'initialisation enchaîné et d'un job planifié rapportant la taille du répertoire média |
| Lab 14 — Observabilité et santé | Lecture des sondes de Castopod, création d'un test de disponibilité et d'une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Observation des variables Redis transmises à la révision et des raisons pour lesquelles Castopod conserve son cache de fichiers malgré tout |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activation d'une journalisation d'audit détaillée et tentative de mise en place d'un périmètre VPC-SC, avec vérification de sa création effective |
