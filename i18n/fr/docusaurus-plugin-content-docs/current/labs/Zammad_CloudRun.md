---
title: "Zammad on Cloud Run — Guide de lab"
description: "Lab pratique : déployez Zammad sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Zammad_CloudRun.md @ ce7fdd13 sha256:9930c6a2da6d -->

# Zammad on Cloud Run — Guide de lab {#zammad-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Zammad_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 55 minutes, dont une grande partie d'attente pour le premier déploiement ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 8 heures.

Zammad est un système de helpdesk et de support client open source (tickets, canaux e-mail, SLA, base de connaissances) développé sur Ruby on Rails. Le module **Zammad on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) sur le port 3000, adossé à une base de données PostgreSQL 15 sur Cloud SQL. C'est un wrapper léger : les éléments spécifiques à Zammad proviennent de la configuration partagée de l'application Zammad — une image personnalisée construite `FROM zammad/zammad:<application_version>` (par défaut `7.3.1`) dont le script de démarrage associe les variables injectées `DB_*` aux noms `POSTGRESQL_*` de Zammad, exporte un fichier `DATABASE_URL` encodé en URL, exécute `zammad-init` (migrations et données de référence) à chaque démarrage, crée le premier administrateur s'il n'en existe aucun, lance le planificateur d'arrière-plan et le serveur WebSocket dans le même conteneur, puis démarre le serveur Rails ; le job `db-init` qui crée la base de données et le rôle ; et un bucket `attachments`. Le wrapper ajoute Redis (activé par défaut, servi depuis le serveur NFS partagé) et le câblage Elasticsearch optionnel. Tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de gestion de tickets de Zammad. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie un socle de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Tronçon principal (tâches 1 et 2).** Déployez un socle de référence avec les valeurs par défaut et vérifiez-le, notamment en vous connectant en tant qu'administrateur. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploiter, observer, dépannage et supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Zammad avec les valeurs par défaut, vous connecter en tant qu'administrateur et trouver toutes les ressources créées | 40–55 min | Référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Zammad sous son propre compte de service au lieu de celui partagé par le locataire (tenant) | 20–25 min | Non | Isolation seule : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Incrémenter `application_version`, tracer la nouvelle image et la révision qu'elle produit, et identifier les champs de nommage inertes | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, comprendre pourquoi une instance reste active pour le planificateur d'arrière-plan de Zammad (récupération d'e-mails, escalades), mesurer le coût du mode sans mise en veille (always-on) et répartir le trafic | 30–40 min | Non (l'instance toujours active fait partie de la référence) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et ajouter une authentification Google en amont de Zammad | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, et observer le déplacement automatique des valeurs nommées comme des identifiants vers Secret Manager | 20 min | Négligeable | Aucune |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et observer le fonctionnement d'une restauration | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Zammad, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un point de montage GCS Fuse, comprendre la véritable utilité du partage NFS et prouver qu'une pièce jointe de ticket survit à un redémarrage | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et l'utilisateur réellement créés par le socle, et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Low | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Enchaîner votre propre job après le job `db-init`, et ajouter un job planifié qui vérifie les réponses de Zammad | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de Zammad face à son démarrage lent, créer un test de disponibilité (uptime check) et une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 20](#lab-20--module-settings-group-20) | 20 | Connecter Zammad à un cluster Elasticsearch pour la recherche textuelle et relire le câblage | 30 min | Oui (un déploiement Elasticsearch) | **[Configuration externe requise]** : un point de terminaison Elasticsearch accessible depuis le VPC |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Identifier précisément les variables Redis injectées par le module et voir comment la configuration de `redis_auth` les modifie | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Zammad depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser toutes les ressources provisionnées.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre — y compris l'ensemble des éléments des labs de fonctionnalités — est modifié ultérieurement via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les saisies selon le nom des labs, puis validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms des champs correspondent aux noms des variables.
- **Update-safe vs not.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** déclenche un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple, un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (Appliquer la sécurité des mises à jour) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent de soumettre volontairement une combinaison non valide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade de *plan* avec un message d'erreur mentionnant la variable et aucune modification n'est apportée — c'est le mécanisme de protection qui fonctionne.
- **One lab at a time.** Appliquez, vérifiez, puis effectuez un **Revert** (Rétablir) avant de commencer le lab suivant, sauf si un lab indique qu'un autre s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos saisies précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous attribuez le même nom à une entrée.
- **Verify by reading the deployed object back.** Un apply réussi (vert) prouve seulement que Terraform est arrivé au bout. Chaque étape de *vérification* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués sans erreur mais n'avaient eu aucun effet ; la relecture est le seul signal fiable.
- **Group 0 variables are never shown on the form** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Zammad (Cloud Run)** dans la liste **Platform Modules**, puis choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image Zammad avec Cloud Build, crée les secrets du mot de passe de la base de données et du premier mot de passe administrateur, exécute le job `db-init` (il crée la base de données PostgreSQL et un rôle avec `CREATEDB`), et démarre le service. À chaque démarrage, l'image exécute `zammad-init`, qui applique les migrations et initialise la base de données avant que le serveur web ne démarre. Les premiers déploiements prennent environ **25 à 45 minutes** (Cloud SQL, la construction de l'image et la première migration occupent l'essentiel du temps ; Cloud SQL est ignoré lorsque `Services_GCP` fournit déjà l'instance).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~zammad" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

Le déploiement de base avec les valeurs par défaut : 2 vCPU / 4 GiB, exactement un instance qui reste active (`min_instance_count = 1`, `max_instance_count = 1`), CPU toujours alloué (`cpu_always_allocated = true`), socket Cloud SQL monté (`enable_cloudsql_volume = true`), Redis activé (`enable_redis = true`, servi depuis le serveur NFS), partage NFS monté sur `/opt/zammad/storage` (`enable_nfs = true`), Elasticsearch désactivé et trois buckets : `gcs-$SERVICE-data` (provenant de `storage_buckets`), `gcs-$SERVICE-attachments` (ajouté par la configuration Zammad ; rien ne le monte) et le bucket de sauvegardes du socle.

> **One instance stays on for the helpdesk's background work.** La récupération des e-mails (toutes les 30 secondes), les escalations et les minuteurs SLA s'exécutent dans le planificateur au sein du même conteneur. Le planificateur a besoin d'une instance qui existe et dispose de processeurs entre les requêtes ; les valeurs par défaut en maintiennent donc une active, facturée en continu. Définir `min_instance_count = 0` et `cpu_always_allocated = false` est plus économique, mais ce traitement attendra alors la visite suivante (Lab 4).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par tous les modules déployés pour le même locataire dans ce projet : réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1). La limite est fixée par la limite de 30 caractères des ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Sign in as the administrator.** Lors de son premier démarrage, avant que le site ne soit public, le conteneur crée l'administrateur `admin@example.com` avec un mot de passe généré. Les **Outputs** (Sorties) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` et connectez-vous avec ce mot de passe. Vous pourrez ensuite le modifier dans Zammad. Définissez le nom de l'organisation sous **Settings → Branding** et l'URL du système sous **Settings → System → Base**. La première requête après le déploiement peut prendre près de deux minutes (démarrage à froid - cold start).

2. Confirmez que le service est en cours d'exécution et que les processus d'arrière-plan ont démarré :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 200
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep "cloud-entrypoint"
   ```

   Lignes de journaux attendues : `Cloud Run: using private IP … for PostgreSQL`, `Exported DATABASE_URL
   (credentials URL-encoded; POSTGRESQL_PASS left raw)`, `No ELASTICSEARCH_URL set — disabling
   Elasticsearch`, `zammad-init complete.`, `Starting zammad-scheduler (background jobs,
   pool=20)…` et `Starting zammad-websocket on 0.0.0.0:6042…`. Les sondes de démarrage et de vivacité sont de type HTTP `GET /`.

3. Vérifiez les paramètres de configuration fournis à Zammad au démarrage :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'].startswith(('DB_','REDIS','ELASTIC','POSTGRESQL','RAILS'))})"
   ```

   Attendu : `DB_HOST` = le répertoire des sockets `/cloudsql/<project>:<region>:<instance>` et `DB_IP` = l'IP privée (Zammad utilise `DB_IP` : sa sonde de disponibilité (readiness) requiert un hôte TCP) ; `DB_NAME` et `DB_USER` les noms préfixés par le locataire créés par le socle (et non `zammad`) ; `DB_PASSWORD` une référence de secret ; `REDIS_HOST` l'adresse du serveur NFS et `REDIS_URL = redis://<that address>:6379` ; `ELASTICSEARCH_ENABLED = false` ; `RAILS_ENV = production`.

4. Connectez-vous en tant qu'administrateur, ouvrez un ticket de test et ajoutez une note interne pour confirmer que les écritures parviennent bien à la base de données.

Résumé de ce que le déploiement de base a provisionné :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Attendez-vous au job `db-init` (ainsi qu'aux jobs de base de données et de sauvegarde du socle), aux secrets du mot de passe de la base de données et du premier mot de passe administrateur, ainsi qu'aux trois buckets répertoriés dans la tâche 1.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Zammad sous son propre compte de service de moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des labels · faire passer l'identité d'exécution à un compte de service dédié · découvrir comment fonctionne la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM et recevant les alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Labels clé-valeur appliqués à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer de compte sur un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle de refus (IAM deny) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque la déploie, et les administrateurs d'urgence (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "support" } # lowercase keys/values
dedicated_service_account_id = "zammad-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications de labels sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: zammad-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~zammad-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-attachments" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Zammad still works under the new identity (DB password + DB + NFS/Redis reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

*Vérifié le `Odoo_CloudRun` ; non réexécuté sur Zammad.*

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la règle IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (procédure pas à pas en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les autorisations de l'identité de déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment de la planification** avec un message indiquant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une règle de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` a posteriori réaffecte chaque job et le service ; effectuez cette opération pendant une période calme. La vider ramène Zammad sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors d'un destroy** (il est lié au périmètre de l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, pas de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant en tant que compte partagé ; le compte dédié est supprimé par le apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre la mise en place d'une nouvelle version à travers une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"zammad"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager. (ex. : 'zammad') |
| `display_name` | `"Zammad Helpdesk"` | Yes | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme. (ex. : 'Zammad Helpdesk') |
| `description` | see `variables.tf` | Yes | Brève description de l'objectif de l'application. (ex. : 'Zammad open-source helpdesk on Cloud Run') |
| `application_version` | `"7.3.1"` | Yes | Tag de version de Zammad. À incrémenter pour déclencher le build d'une nouvelle image et une révision. (ex. : '7.3.1') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
description         = "Zammad helpdesk (lab)"   # recorded on the Cloud Run service
application_version = "<an exact tag>"          # e.g. a newer zammad/zammad tag; default 7.3.1
```

Le tag correspond à l'image de base du build personnalisé (`FROM zammad/zammad:<tag>`), il doit donc exister sur la page `zammad/zammad` de Docker Hub. Zammad nécessite PostgreSQL 15 ou une version ultérieure, que le module provisionne.

**Ce que font les champs spécifiques à Zammad dans ce groupe :**

- `description` est actif : le wrapper l'intègre dans la configuration de l'application et le socle l'écrit dans la description du service Cloud Run.
- `display_name` est **inerte** sur cette variante. La configuration de Zammad ne comporte aucun nom d'affichage, le socle utilise donc par défaut `Cloud Run Application` pour le tableau de bord de surveillance quel que soit le texte saisi. Cela ne modifie pas le nom affiché par Zammad ; celui-ci se paramètre sous **Settings → Branding**.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Un changement de version exécute Cloud Build (plusieurs minutes ; l'image de base est volumineuse) et crée une nouvelle révision ; la description est mise à jour sur place. Rien n'est détruit. Au premier démarrage de la nouvelle révision, `zammad-init` effectue la migration de la base de données vers la version supérieure. Effectuez d'abord une sauvegarde (Lab 7) — un retour arrière (rollback) de révision n'annule pas une migration.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# The image the revision runs
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # …/zammad:<your tag> (or its digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The migrations ran on start-up
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 | grep -E "zammad-init|migrat"
```

Vos tickets sont toujours là : le contenu réside dans Cloud SQL, et non dans la révision. *Incrémentation de version, build personnalisé et nouvelle révision vérifiés sur `App_CloudRun` et `Odoo_CloudRun` ; non réexécuté sur Zammad.*

#### Pour aller plus loin {#explore-further-1}

- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé. Le test a également mis en évidence le piège inverse — une image reconstruite sous un tag inchangé n'a pas généré de nouvelle révision — par conséquent, après avoir modifié la définition de l'image, changez également la version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire ne prévient pas. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un tout nouveau service, une nouvelle base de données, de nouveaux buckets et secrets, et laisse les anciens orphelins ou les détruit.
- `application_name` plus `tenant_id` doivent respecter la limite de 63 caractères pour les noms — une vérification au moment du plan rejette les noms trop longs.
- Passer à une version de Zammad plus ancienne que celle ayant migré la base de données n'est pas pris en charge en amont.

#### Rétablir {#revert-1}

Restaurez la valeur par défaut `description`. Laissez `application_version` sur le tag vers lequel vous avez migré.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Zammad, comprendre pourquoi une instance reste active pour son planificateur en arrière-plan et déployer en toute sécurité avec le fractionnement du trafic.

**Vous allez :** configurer le processeur et la mémoire · vérifier le processeur toujours alloué et l'instance toujours active · apprendre à laisser le site en veille · étiqueter et fractionner le trafic entre révisions · voir quels champs d'exécution sont dynamiques.
**Durée :** 30–40 min · **Coût :** aucun au-delà de la base, qui facture déjà une instance en continu · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | Oui | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour compiler une image modifiée à partir des sources à l'aide de Cloud Build. |
| `container_image` | `""` | Oui | URI complet de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Zammad par défaut. |
| `cpu_limit` | `"2000m"` | Oui | Limite de processeur allouée à chaque instance de conteneur (par ex. '2000m'). |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Zammad requiert au moins 2Gi pour un fonctionnement fiable (par ex. '4Gi'). |
| `cpu_always_allocated` | `true` | Oui | Lorsque cette option est activée (valeur par défaut ici), le conteneur conserve son processeur entre les requêtes (facturation basée sur les instances). Le planificateur de Zammad, qui récupère les e-mails et exécute les déclencheurs et les escalades, réside dans le conteneur. Il a donc besoin de processeur sans requête entrante. Associé à min_instance_count = 1, cela coûte le prix d'un conteneur en continu. Définissez sur false, avec min_instance_count = 0, pour payer uniquement lorsque le site est utilisé ; ce travail attend alors la prochaine visite. |
| `container_resources` | `null` | Oui | Limites de ressources processeur et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex. '2000m'). memory_limit est spécifié en Mi ou Gi (par ex. '4Gi'). Lorsqu'il est défini, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Oui | Nombre minimal de conteneurs restant en cours d'exécution. Par défaut 1 : le planificateur de Zammad, qui récupère les e-mails et exécute les déclencheurs et les escalades, réside dans le conteneur. Sans instance, ce travail s'arrête lorsque personne n'utilise le site. Un conteneur s'exécute donc et est facturé en continu. Définissez sur 0, avec cpu_always_allocated = false, pour laisser le site en veille lorsqu'il est inactif : beaucoup moins cher, mais ce travail attend la prochaine visite (par ex. 1). |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coûts. Doit être >= min_instance_count. Par défaut 1 : chaque conteneur exécute le planificateur de Zammad, et Zammad en attend exactement un ; s'il y en a plus, la récupération des e-mails et les jobs planifiés s'exécutent une fois par conteneur. N'augmentez cette valeur que si vous l'acceptez (par ex. 1). |
| `container_port` | `3000` | Oui | Port TCP sur lequel Zammad écoute à l'intérieur du conteneur. Par défaut 3000 (railsserver). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé). |
| `timeout_seconds` | `300` | Oui | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504 (par ex. 300). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour des connexions sécurisées par socket Unix PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Toujours vrai pour Zammad (image Docker Hub). |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour les déploiements canary. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run (par ex. 'http1' ou 'h2c'). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy (par ex. '/cloudsql'). |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # Rails + scheduler + WebSocket share one container
memory_limit         = "4Gi"     # the form text asks for at least 2 GiB
cpu_always_allocated = true      # the default: the scheduler fetches email every 30 s, between requests
min_instance_count   = 1         # the default: the scheduler always exists, no 106-second cold start
max_instance_count   = 1         # the default: one instance, one scheduler
timeout_seconds      = 600
service_labels       = { tier = "helpdesk" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

`min_instance_count` et `cpu_always_allocated` sont les valeurs par défaut, détaillées ici. Les deux ont leur importance, et pour des raisons différentes : `min_instance_count = 1` garantit qu'une instance — et donc le planificateur — existe bel et bien ; `cpu_always_allocated = true` lui fournit du processeur lorsqu'aucune requête n'est en cours.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre étiquette et votre annotation. *Vérifié le `Odoo_CloudRun` ; non réexécuté sur Zammad.* Confirmez ensuite qu'une instance reste active : attendez 20 minutes sans trafic et mesurez le temps de réponse d'une requête — elle devrait répondre en moins d'une seconde, sans subir de démarrage à froid (cold start).

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur la précédente, avec un tag stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag dispose de sa propre URL (`https://canary---...run.app`). Les entrées dont la somme ne fait pas 100, ou une entrée de révision sans `revision`, font échouer le plan.
- **Laisser le site en veille.** Définissez `min_instance_count = 0` et `cpu_always_allocated = false`. Vous ne payez alors pour Cloud Run que lorsque le site est utilisé, mais la récupération des e-mails, les escalades et les minuteurs SLA attendent la prochaine visite, et cette visite doit supporter un démarrage à froid.
- **Processeur basé sur les requêtes avec une instance active.** Définissez `cpu_always_allocated = false` tout en conservant `min_instance_count = 1` : l'instance reste active, mais le processeur est bridé entre les requêtes, ce qui ralentit ou bloque le planificateur de Zammad. Zammad enregistre chaque exécution du planificateur : dans Cloud SQL Studio, exécutez `SELECT name, last_run, status FROM schedulers ORDER BY last_run DESC NULLS LAST;` et observez `Check channels.` (période de 30 s). *Code uniquement* sur Cloud Run — l'enregistrement de test a lu cette table sur GKE.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour voir la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester sur 3000 — le serveur Rails s'y lie (`ZAMMAD_RAILSSERVER_PORT`). Le serveur WebSocket sur le port 6042 n'est pas accessible sur Cloud Run ; le navigateur revient au mécanisme de sondage (polling).
- `memory_limit` en deçà de 2 Gio est inférieur à ce que demande le texte du formulaire.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14 ; le définir sur 0 supprime le test de disponibilité.
- **Chaque instance exécute son propre planificateur et serveur WebSocket.** Le Zammad d'origine n'exécute qu'un seul planificateur, c'est pourquoi `max_instance_count` vaut 1 par défaut. Si vous augmentez cette valeur, une seconde instance lance un second planificateur, et la récupération des e-mails ainsi que les jobs planifiés s'exécutent une fois par conteneur. Ce cas de figure n'a pas été mesuré. N'augmentez cette valeur que si vous l'acceptez.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

La restauration (revert) crée une révision supplémentaire et rétablit les valeurs par défaut. Une instance reste active et continue d'être facturée en continu.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Zammad et exiger une connexion Google avant qu'un utilisateur ne voie la page de connexion de Zammad.

**Vous allez :** restreindre le trafic entrant (ingress) et observer la page 404 spécifique · choisir un mode de trafic sortant (egress) · lire (ou apply) l'IAP et observer les garde-fous (guardrails) lors du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic peuvent atteindre le service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé à travers le VPC. |
| `enable_iap` | `false` | **Non** | Active l'Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs ayant obtenu l'accès via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google ayant obtenu l'accès via l'IAP. (ex. : ['group:support@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (ingress, sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement sur la base de données ou le stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200. *Vérifié sur `App_CloudRun` ; non réexécuté sur Zammad.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Zammad.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans aucun utilisateur ou dans un projet sans écran de consentement. Le plan échoue avant qu'aucun changement ne soit appliqué. C'est voulu : l'activation de l'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Zammad injoignable par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Zammad (récupération IMAP/POP3, SMTP) via Cloud NAT. Vérifiez que le service répond toujours avec le code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission invoker manquante ; la page 404 propre à Zammad = mauvais chemin.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le composant `enable_cdn` du Lab 10.
- L'IAP ajoute une étape de connexion en amont de Zammad ; Zammad requiert toujours sa propre authentification derrière. Les clients qui ouvrent des tickets via le formulaire web devront également disposer d'un compte Google figurant sur votre liste d'autorisations (allow-list).

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver l'IAP rétablit la liaison invoker publique.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre des configurations et des identifiants à Zammad en toute sécurité, et voir le module masquer les valeurs ressemblant à des identifiants en dehors du texte en clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret existant dans Secret Manager · observer la conversion automatique d'une variable nommée comme un identifiant en secret.
**Durée :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte brut injectées dans la révision Cloud Run. À utiliser pour les configurations de Zammad non sensibles. (ex. : &#123; ZAMMAD_RAILSSERVER_HOST = "0.0.0.0" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer de secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Oui | Nombre de secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets dans Secret Manager. (ex. '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, comme l'exigent les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create zammad-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"
  ZAMMAD_LAB_MARKER = "group-6"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { ZAMMAD_LAB_SECRET = "zammad-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à la création d'un nouveau secret (pour `SMTP_PASSWORD`), à l'attribution de rôles IAM sur les secrets et à une nouvelle révision.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|ZAMMAD_LAB_MARKER|ZAMMAD_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Attendu : `TZ` et `ZAMMAD_LAB_MARKER` comportent des lignes `value:` en clair ; `ZAMMAD_LAB_SECRET` et `SMTP_PASSWORD` affichent des blocs `secretKeyRef` (aucun texte en clair) ; un secret nommé `secret-$SERVICE-env-smtp-password-...` existe. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zammad.* Vos variables sont fusionnées après celles de la configuration propre à Zammad ; par conséquent, une clé que vous définissez ici (par exemple `ELASTICSEARCH_ENABLED`) remplace la valeur du module.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et réappliquez (re-apply) : `SMTP_PASSWORD` s'affiche désormais en texte brut pour toute personne disposant d'un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement indiquant son nom (il n'échoue pas), puis la révision ne parvient pas à démarrer car le secret ne peut pas être résolu.
- **Canaux de messagerie.** Les comptes de messagerie entrants et sortants de Zammad sont configurés dans l'interface utilisateur (**Settings → Channels → Email**) et stockés dans sa base de données, et non dans les variables d'environnement.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus lorsqu'une instance démarre. L'ajout d'une nouvelle version d'un secret référencé n'est pris en compte par Zammad qu'lors de la révision suivante ou du redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec une réplication automatique (globale) est rejeté par la stratégie d'emplacement.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete zammad-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de la base de données, en effectuer une à la demande et savoir comment la restaurer.

**Vous allez :** modifier le calendrier de sauvegarde et la durée de rétention · exécuter une sauvegarde à la demande et examiner le contenu de l'archive · observer le fonctionnement d'une restauration.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Exécute le job `$SERVICE-backup-import` pendant l'apply, restaurant `backup_file` dans une base de données **vide**. L'opération refuse une base de données contenant déjà des tables. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'importation de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour la source GCS, indiquez le nom du fichier au sein du bucket de sauvegardes (ex. : 'backup.sql'). Pour la source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

#### Étape 1 — Configurer {#step-1--configure-5}

Modifiez d'abord uniquement le calendrier de sauvegarde et la rétention, puis effectuez une sauvegarde :

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Modifie sur place le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (environ 1 minute) ; le service n'est pas touché.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" \
  --format="table(name.basename(),schedule,state)" | grep "$SERVICE"     # …-backup-schedule  30 4 * * *  ENABLED
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file (list recursively)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -r -l "gs://gcs-$SERVICE-backups/backups/"
```

Attendez-vous au nouveau calendrier, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime les archives situées dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau `backups/backup-<timestamp>.tar.gz` contenant un `pg_dump` de la base de données Zammad (tickets, utilisateurs, paramètres et — avec le stockage de base de données par défaut de Zammad — les pièces jointes). *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zammad.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données (tickets, utilisateurs, paramètres et, avec le stockage par défaut de Zammad, les pièces jointes) ainsi que le disque partagé. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Par conséquent, effectuez la restauration dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne démarre pas Zammad.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` correspond au nom du service du nouveau déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant que Zammad ne démarre :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site et ouvrez un ticket comportant une pièce jointe. Les mots de passe de l'ancien site s'appliquent, y compris celui de l'administrateur ; le mot de passe présent dans le secret du nouveau site n'est pas utilisé.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Cette opération a été exécutée sur `Zammad_GKE`, et non sur Cloud Run : le ticket, les textes et la pièce jointe étaient présents, et l'administrateur s'est connecté avec le mot de passe de l'ancien site.*

#### Pour aller plus loin {#explore-further-5}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que le disque partagé sous `nfs_files/`.
- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Zammad dispose également de ses propres scripts de sauvegarde en amont ; ils ne sont pas intégrés à ce module.

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'interrompt avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et mettez à jour à nouveau.
- `backup_file` est un chemin au sein du bucket de sauvegardes, et non un URI. Un nom incorrect fait échouer le job d'importation, et l'apply avec lui.
- Le bucket de sauvegardes est supprimé avec le déploiement. Copiez les archives que vous souhaitez conserver ailleurs avant la tâche 6.
- Une importation qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir le Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses actions (et ce qu'il ne fait pas), et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses composants associés · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements de Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (étendues `repo`, `admin:repo_hook`), soit un identifiant d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour un déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Personal Access Token GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | Identifiant d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer la CI/CD des déploiements Cloud Build directs vers un pipeline Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque la politique exige des attestations. La politique s'applique à l'ensemble du projet et se définit dans Services_GCP (binauthz_evaluation_mode). |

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

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de l'application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push vers la branche. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub est ici *code only* (il nécessite votre dépôt). Non réexécuté sur Zammad.*

#### Pour aller plus loin {#explore-further-6}

- **Gardes-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : tous deux échouent au plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, y compris pour les retours arrière.
- Cloud Deploy constitue un **second chemin de code** : chaque étape dispose de son propre service, de sa propre base de données et de ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à l'instar du chemin direct.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** stocker deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le bucket de sauvegardes du déploiement (`gcs-$SERVICE-backups`).

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue de manière explicite :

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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2 à 3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à voir `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zammad.*

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour observer quelles instructions nécessitent l'utilisateur racine.
- Configurez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait silencieusement rien du tout).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire doté de privilèges globaux à l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; appliquez. Supprimez les fichiers mis en scène : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` demeure dans la base de données.

Ne modifiez pas les tables propres de Zammad à partir de SQL ; Zammad met en cache ses paramètres et s'attend à retrouver son schéma. Utilisez l'interface d'administration ou `rails runner`.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Zammad derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui déploie l'équilibreur de charge et active le trafic entrant) · accéder à Zammad via un nom d'hôte automatique `nip.io` · vérifier que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus clair du temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé requiert un DNS que vous maîtrisez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor frontal d'un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages IP CIDR autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry (par ex. 7). |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc aucun effet dans ce cas (vérifié en conditions réelles : la définition à 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées (par ex. 30). REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc aucun effet dans ce cas (vérifié en conditions réelles : la définition à 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Prévoyez environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) ainsi qu'une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut nécessiter 15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Zammad through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux, et les deux URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zammad.*

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `support.<your-domain>` pointant vers `LB_IP`, puis configurez `application_domains = ["support.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez le comportement du CDN sur un élément statique avec `curl -sI "https://$LB_HOST/favicon.ico" | grep -i -E "age|cache"` lors de requêtes répétées (*code uniquement* : non mesuré sur Zammad).
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour observer la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles du WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Zammad génère les liens dans les e-mails et les notifications à partir de son propre paramètre **System URL** (situé sous **Settings → System → Base**). Modifiez-le pour y inscrire le nom d'hôte de l'équilibreur de charge une fois Cloud Armor activé, sous peine de voir les liens pointer vers l'URL fermée `run.app`.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière (rollback) supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et un point de montage GCS Fuse, comprendre à quoi sert réellement le partage NFS de Zammad, et prouver qu'une pièce jointe de ticket survit à un redémarrage.

**Vous allez :** ajouter un bucket et un point de montage GCS Fuse · vérifier l'emplacement de stockage des pièces jointes · effectuer un test d'écriture, de redémarrage et de lecture sur une pièce jointe.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des pièces jointes de Zammad. |
| `nfs_mount_path` | `"/opt/zammad/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté (par ex. '/opt/zammad/storage'). |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée (par ex. 'app-nfs'). Non affiché dans le formulaire : ce paramètre n'a aucun effet, le serveur de fichiers étant découvert ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers via GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

La configuration de Zammad ajoute son propre bucket `attachments` en plus de `storage_buckets`, de sorte que celui-ci reste présent indépendamment de ce que vous listez ici.

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /opt/zammad/storage, and /cloudsql
```

*Création de buckets et montages GCS Fuse vérifiés sur `Odoo_CloudRun` ; non réexécutés sur Zammad.* Zammad ne lit pas `/mnt/gcs-media`.

**Où vont les pièces jointes.** La méthode de stockage de Zammad est un paramètre de sa propre base de données (**Settings → System → Storage**), que le module ne modifie pas ; la valeur par défaut en amont pour Zammad est *Database* (Base de données). Avec cette valeur par défaut, les pièces jointes sont des lignes dans Cloud SQL et le partage NFS situé à `/opt/zammad/storage` ne leur est pas dédié. Le passage du paramètre à *Filesystem* (Système de fichiers) amène Zammad à écrire sous `/opt/zammad/storage`, qui correspond au partage NFS. Aucun des deux n'a été mesuré sur ce module.

**Écriture, redémarrage et lecture d'une pièce jointe.** Ouvrez un ticket, attachez un petit fichier, puis forcez une nouvelle révision et relisez-le :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Rechargez le ticket et téléchargez la pièce jointe : elle doit toujours s'ouvrir. (La **Update** suivante supprime à nouveau la variable `LAB_RESTART`, ce qui est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) entraîne la suppression de ce bucket et de son contenu (`force_destroy` est défini sur true par défaut).
- **Ne désactivez pas `enable_nfs` tant que `enable_redis = true` et `redis_host` sont vides.** Le serveur NFS héberge également le Redis du tenant ; la variable injectée `REDIS_HOST` est égale à `NFS_SERVER_IP`, et sans ce serveur, Zammad perd Redis. Vérifiez à l'aide de la commande de la tâche 2 avant toute modification.
- `gcs-$SERVICE-attachments` est créé par la configuration de Zammad mais n'est monté nulle part ; il ne contient pas les pièces jointes de Zammad.
- `nfs_instance_name` et `nfs_instance_base_name` permettent de sélectionner le serveur NFS utilisé par le module (un serveur nommé ou le nom de base pour celui créé en mode autonome). Ce serveur héberge également le Redis du tenant, de sorte que pointer Zammad vers un autre serveur déplace aussi son Redis. Conservez leurs valeurs par défaut.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et retire le point de montage.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données créée par le module socle et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · comparer `DB_HOST` et `DB_IP` · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service répartiteur) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Zammad requiert PostgreSQL (par ex. 'POSTGRES_15'). |
| `db_name` | `"zammad"` | Oui | Nom de la base de données PostgreSQL pour Zammad (par ex. 'zammad'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"zammad"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Zammad (par ex. 'zammad'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16-64 (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même mécanisme que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run (par ex. 90). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

**Ce que font `db_name` et `db_user` :** rien. Elles sont transmises à la configuration de Zammad, qui les transmet au module socle, et le module socle nomme toujours la base de données et le rôle d'après le service (`$SERVICE`). Le script de démarrage lit `DB_NAME` et `DB_USER`, qui portent ces noms.
Ne les modifiez pas.

Les champs d'alias (`db_host_env_var_name` et associés) appartiennent au groupe 0 (Annexe) et ne figurent pas sur le formulaire.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, le service répartiteur, le déclencheur Eventarc et un compte de service dédié au rotateur (environ 4 minutes).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# The database and role the foundation really created
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"

# Socket path and private IP, side by side
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "name: DB_(HOST|IP)"
```

Attendez-vous à trouver une base de données et un rôle nommés d'après le service, `DB_HOST = /cloudsql/<project>:<region>:<instance>`
et `DB_IP = <private IP>`. Le script de démarrage de Zammad utilise délibérément `DB_IP` : la sonde de disponibilité (readiness) propre à Zammad ouvre une connexion TCP, qu'un chemin de socket ne peut pas satisfaire.

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à voir `=== Rotation complete. New=… Old=… ===` et une nouvelle version de `ENABLED` avec la précédente
`DISABLED`. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zammad.* Zammad construit
`DATABASE_URL` à partir du mot de passe au démarrage du conteneur, de sorte que seule une nouvelle instance utilise le nouveau. Si les journaux du rotateur ne contiennent aucune ligne `Step 4b: Rolling a new revision`, forcez-en une avec
`gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --update-env-vars=ROTATION_CHECK="$(date +%s)"`
et reconnectez-vous.

#### Pour aller plus loin {#explore-further-10}

- Le script de démarrage encode en URL l'utilisateur et le mot de passe dans `DATABASE_URL` mais laisse
  `POSTGRESQL_PASS` brut, car Zammad lit ces deux éléments via des chemins de code différents. Un mot de passe pivoté contenant `@` ou `%` est donc sûr — la raison de cette distinction est expliquée dans le script.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien. Pour rétablir la situation, relancez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** Zammad 6 nécessite PostgreSQL 15 ou une version ultérieure ; `MYSQL` ou `NONE` l'empêche de démarrer.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond au nouvel essai sans SSL de psql, et non à une erreur TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents autour de Zammad sans perdre le job `db-init` essentiel du module.

**Vous allez :** enchaîner un job après le job d'initialisation par défaut · ajouter un job planifié qui vérifie les réponses de Zammad · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés pendant le déploiement pour initialiser Zammad. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes pour la maintenance de Zammad. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # optional: a job named db-init replaces the built-in one
    name = "db-init", description = "Create the Zammad database and role"
    image = "postgres:15-alpine", script_path = "../Zammad_Common/scripts/db-init.sh"
    execute_on_apply = true
    cpu_limit = "1000m", memory_limit = "512Mi", timeout_seconds = 600, max_retries = 1
  },
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove ordering"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran after db-init' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "helpdesk-check", schedule = "17 3 * * *", image = "curlimages/curl:8.8.0"
  command = ["/bin/sh", "-c"]
  args = ["curl -s -o /dev/null -w 'zammad answered %{http_code}\\n' https://<your service host>/"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Remplacez `<your service host>` par la partie hôte de `$SERVICE_URL`.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-helpdesk-check` et le déclencheur du planificateur, et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran after db-init"

gcloud scheduler jobs describe "$SERVICE-helpdesk-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-helpdesk-check-trigger" --location="$REGION" --project="$PROJECT"
# after a couple of minutes (a cold Zammad takes ~106 s to answer):
gcloud logging read "resource.labels.job_name=\"$SERVICE-helpdesk-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "zammad answered 200"
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le planificateur est `ENABLED` avec votre expression cron, et l'exécution manuelle enregistre le code d'état dans les journaux. *Jobs d'initialisation enchaînés et jobs planifiés vérifiés sur `Odoo_CloudRun` ; non réexécutés sur Zammad.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Ajoutez `secret_env_vars` à un job pour lui associer un secret, comme le fait `db-init`.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous transmettez dans `initialization_jobs` s'exécutent parallèlement à `db-init` ; un job nommé `db-init` le **remplace**. Un remplacement qui ne crée pas le rôle de base de données empêche Zammad de démarrer.
- `script_path` est relatif au répertoire du module, tel qu'indiqué.
- Les jobs d'initialisation contournent le script de démarrage de Zammad ; ce sont de simples conteneurs exécutant votre commande. Le schéma est créé par `zammad-init` au sein du service, et non par un job.
- Un job Cloud Run n'est pas l'endroit approprié pour les tâches récurrentes de Zammad — celles-ci relèvent du planificateur interne au service (Lab 4).
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Les valeurs par défaut du module sont rétablies ; vos jobs et le déclencheur sont supprimés.

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Zammad pour tenir compte de son démarrage lent, configurer un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte sur une métrique.

**Vous allez :** inspecter et ajuster les sondes en cours d'exécution · créer un test de disponibilité sur `/` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; nécessite l'instance toujours active, qui est la valeur par défaut) · **Prérequis :** `min_instance_count >= 1` (par défaut) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) Cloud Run. Zammad a un démarrage lent en raison de la migration du schéma. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) Cloud Run. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) au niveau du service Cloud Run. Détermine le moment où le conteneur est prêt à recevoir du trafic après son démarrage. Zammad a un démarrage lent en raison de la migration du schéma au premier lancement. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échecs consécutifs au nombre de failure_threshold, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring (uptime check). |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # the default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "zammad-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) ainsi que votre politique d'alerte, et déploie une nouvelle révision pour la modification de la sonde. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-zammad-request-volume`. Dans la console, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques minutes. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Zammad.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et ré-appliquez : le test de disponibilité est supprimé. C'est voulu — un test ciblant un service passant à zéro le signale soit comme arrêté pendant qu'il veille, soit le maintient actif tout en le facturant silencieusement comme toujours actif.
- Modifiez `startup_probe_config` et constatez qu'aucun changement n'apparaît sur la révision — confirmant ainsi quels champs sont dynamiques.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : l'interface front-end de Cloud Run répond elle-même à ce chemin, de sorte qu'un test externe échouerait indéfiniment alors que le service est sain.
- Ne raccourcissez pas la sonde de démarrage. Sa valeur par défaut (HTTP `/`, délai de 60 s, jusqu'à 30 tentatives espacées de 15 s) couvre `zammad-init`, qui exécute les migrations avant le démarrage du serveur web à chaque lancement ; l'enregistrement de test a mesuré environ 106 s entre l'état froid et la première réponse.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 20 — Paramètres du module (Groupe 20) {#lab-20--module-settings-group-20}

> **Objectif :** connecter Zammad à un cluster Elasticsearch pour la recherche en texte intégral, et vérifier via les retours que la configuration a bien atteint le conteneur et les paramètres internes de Zammad.

**Vous allez :** pointer Zammad vers un point de terminaison Elasticsearch · lire les variables injectées et le journal de démarrage · vérifier le paramètre `es_url` enregistré par Zammad.
**Durée :** 30 min · **Coût :** oui — le déploiement Elasticsearch en lui-même · **Prérequis / configuration externe :** **[Configuration externe requise]** un point de terminaison Elasticsearch accessible par Cloud Run. Dans le catalogue, il s'agit de `Elasticsearch_GKE` exposé sur un équilibreur de charge **interne** (un service Cloud Run ne peut pas résoudre `*.svc.cluster.local`), avec l'ID du secret contenant son mot de passe.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `elasticsearch_url` | `""` | Oui | Point de terminaison HTTP Elasticsearch pour la recherche en texte intégral de Zammad. Défini sur la sortie elasticsearch_endpoint de Elasticsearch_GKE (par exemple, 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `elasticsearch_password_secret` | `""` | Oui | ID du secret Secret Manager contenant le mot de passe Elasticsearch (fourni en sortie sous le nom elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté en tant que ELASTICSEARCH_PASSWORD et le socle accorde au compte de service de la charge de travail le rôle secretAccessor. Laissez vide pour un cluster non authentifié. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
elasticsearch_url             = "http://<internal LB address>:9200"   # host:port also accepted
elasticsearch_username        = "elastic"
elasticsearch_password_secret = "<secret ID from Elasticsearch_GKE>"  # an ID, not the password
```

Laissez les trois champs vides pour désactiver Elasticsearch (valeur par défaut).

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Ajoute les variables ainsi qu'une référence de secret, et déploie une nouvelle révision (comptez environ 3 minutes plus le temps de démarrage de Zammad).

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 ELASTICSEARCH
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 \
  | grep -E "Elasticsearch|es_url"
```

Attendu : `ELASTICSEARCH_ENABLED = true`, `ELASTICSEARCH_URL` et `ELASTICSEARCH_USERNAME` en tant que valeurs en clair et `ELASTICSEARCH_PASSWORD` en tant que référence de secret ; les journaux affichent `Elasticsearch configured
at http://…`, `Elasticsearch authentication enabled (user: elastic)` et `Overriding es_url in DB
to …`. Le script de démarrage découpe l'URL en noms `ELASTICSEARCH_HOST` / `_PORT` / `_SCHEMA` lus par le point d'entrée propre à Zammad, associe l'utilisateur et le mot de passe à `ELASTICSEARCH_USER` / `_PASS`, et après `zammad-init` écrit l'URL dans le paramètre `es_url` de Zammad. Recherchez ensuite le texte d'un ticket dans la barre de recherche de Zammad. *Code uniquement* — l'enregistrement de test de Zammad a été exécuté avec Elasticsearch désactivé, rien de tout cela n'a donc été mesuré.

#### Pour aller plus loin {#explore-further-13}

- Laissez `elasticsearch_url` vide et lisez le journal : `No ELASTICSEARCH_URL set — disabling
  Elasticsearch`. Sans cela, le processus d'initialisation de Zammad attendrait un hôte nommé `zammad-elasticsearch` qui n'existe pas.

#### Points de vigilance {#watch-out-for-13}

- **Le point de terminaison doit être accessible depuis le VPC.** Un nom DNS Kubernetes interne au cluster ou une adresse externe uniquement entraînera l'échec de `zammad-init` à chaque démarrage. Conservez `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` (Lab 5) pour une adresse interne.
- Un cluster sécurisé dont le mot de passe est manquant provoque l'échec de la reconstruction de l'index de recherche au démarrage avec une erreur HTTP 401, et l'instance ne devient jamais prête.
- `elasticsearch_password_secret` correspond à l'ID du secret, et non à sa valeur. Le secret doit déjà exister.
- Ne copiez pas l'adresse d'un Elasticsearch ou l'ID d'un secret provenant de la configuration d'un autre déploiement ; ils appartiennent à ce locataire (tenant) et à ce projet.

#### Rétablir {#revert-13}

```hcl
elasticsearch_url             = ""
elasticsearch_username        = ""
elasticsearch_password_secret = ""
```

Les variables sont supprimées et le script de démarrage désactive à nouveau Elasticsearch. Le paramètre `es_url` enregistré dans Zammad conserve l'ancienne adresse jusqu'à ce que vous la supprimiez sous **Settings → System → Elasticsearch** (Paramètres → Système → Elasticsearch) (*code uniquement*).

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à Zammad concernant Redis, et de quelle manière la définition d'un mot de passe modifie ce comportement.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

> **Un seul Zammad par tenant.** Le Redis du tenant (sur la machine virtuelle NFS partagée) constitue un espace de clés unique utilisé par toutes les applications du tenant, sans mot de passe, et ce module ne définit aucun préfixe de clé par déploiement pour Zammad. Deux déploiements de Zammad dans un même tenant partageraient par conséquent le même espace de clés Redis. Ce cas n'a pas été mesuré sur Zammad ; déployez un second Zammad sous un `tenant_id` différent, ou dotez-le de son propre serveur Redis avec `redis_host`.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis pour la mise en cache des sessions de Zammad et la mise en file d'attente des jobs d'arrière-plan. Requis pour les déploiements de production. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est à true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex., '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si aucun n'est requis. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que cette valeur est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois définie, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-14}

Lire les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la machine virtuelle NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.
*Vérifié sur `App_CloudRun` ; non re-exécuté sur Zammad.*

**Ce que Zammad en fait.** Son script de démarrage utilise `REDIS_URL` lorsque le socle en fournit un ; lorsque `redis_auth` est défini et que `REDIS_URL` est retiré, il construit lui-même `redis://:<password>@host:port` à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH` (et ne l'affiche jamais). Ainsi, contrairement à une application qui ne lit que `REDIS_URL`, Zammad continue de fonctionner lorsqu'un mot de passe est défini, à condition que le serveur possède réellement ce mot de passe. Dans ce lab, ce n'est pas le cas : le port et le mot de passe ci-dessus ne pointent vers rien, attendez-vous donc à ce que la connexion Redis de Zammad échoue jusqu'à ce que vous effectuiez un retour arrière.

#### Pour aller plus loin {#explore-further-14}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a aucun hôte vers lequel se replier.

#### Points de vigilance {#watch-out-for-14}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée produit une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Ne désactivez pas `enable_redis` sur Zammad 6 : il utilise Redis, et sans cela le script de démarrage ne dispose d'aucun `REDIS_URL` à lui fournir (*code uniquement*).

#### Rétablir {#revert-14}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` est restitué et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un tel périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` doit ne pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque défini sur true, les violations VPC-SC sont journalisées mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit néanmoins.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

*La journalisation d'audit et le chemin d'évitement VPC-SC ont été vérifiés sur `App_CloudRun` ; non re-exécutés sur Zammad.*

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-15}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe qu'avec la journalisation d'audit activée.

#### Points de vigilance {#watch-out-for-15}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une IP venait à manquer dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Task 3 — Explorer et maintenir en conditions opérationnelles (Jour 2) {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les saisies des instances min/max et en cliquant sur **Update** (mettre à jour) sur la page des détails du déploiement — le module détient la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Voir le lab 4.

3. **Mettre à jour la version de l'application** en modifiant la saisie de la version via **Update** (mettre à jour) sur la page des détails du déploiement ; une nouvelle image est compilée ou mise en miroir et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` s'exécutent également à chaque **Update** (mise à jour).

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée dispose généralement uniquement d'une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe issu de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveiller les quotas régionaux.** Un service always-on (toujours actif) consomme le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** (mettre à jour) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de signaler `Ready`.

---

## Task 4 — Observer : Journaux et surveillance {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux (Logs Explorer) :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des stratégies d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (lab 14) ; confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Politiques (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging** (Journaux) → **Logs Explorer** (Explorateur de journaux) avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Résoudre les problèmes et déboguer {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée dans le conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` ou une sonde de vivacité (liveness) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (lab 5) — 404 de l'application, 404 de Google (absence de `run.invoker` ou chemin géré par le frontal comme `/healthz`) ou 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **200 mais le helpdesk ne fait rien en arrière-plan :** `/` renvoie 200 alors que les e-mails ne sont pas récupérés et que les escalades ne se déclenchent pas. Vérifiez le planificateur (lab 4) : `min_instance_count = 0` ou `cpu_always_allocated = false` l'arrête, et le journal ne doit afficher aucun plantage de `background-worker.rb`.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne suivante `pg_hba.conf … no encryption` est la nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Un job nommé `db-init` dans `initialization_jobs` remplace la configuration de base de données intégrée.
- **L'application a perdu son URL Redis :** paramétrer `redis_auth` retire `REDIS_URL` (lab 21).
- **Échec du test de disponibilité (uptime check) sur un service sain :** il sonde `/healthz` via le frontal ; utilisez `/` (lab 14). Aucun test de disponibilité du tout : `min_instance_count` vaut 0, le service se met donc à l'échelle à zéro.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec un cycle écriture-redémarrage-lecture (lab 11) — un point de montage sur le mauvais chemin a l'air sain mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (lab 10).
- **Le plan échoue sur l'IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant toute modification (labs 2, 5, 10).
- **Échec de la compilation ou de la mise en miroir de l'image :** examinez l'historique de Cloud Build pour le journal du build en échec sous Cloud Build → Historique (History).
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière (fence) active, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de processeur Cloud Run régional est saturé par les services always-on ; réduisez les autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Task 6 — Nettoyer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie le déploiement). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, la base Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Le secret `zammad-lab-marker` que vous avez créé | `gcloud secrets delete zammad-lab-marker --project="$PROJECT"` |
| Lab 9 | Les fichiers locaux `01-create.sql` / `02-insert.sql` (les copies dans le bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | L'enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagé ; à conserver ou supprimer intentionnellement |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** (Supprimer).

### Notes spécifiques à Zammad pour les tâches 3 à 6 {#zammad-specific-notes-for-tasks-36}

- **Le mot de passe généré ne permet pas de se connecter :** il s'agit du *premier* mot de passe. Le déploiement ne modifie jamais un compte existant et le secret ne suit pas un mot de passe choisi dans Zammad.
- **Première requête lente.** Un Zammad froid met environ 106 secondes à répondre, car `zammad-init` exécute des migrations à chaque démarrage. Un `503` ou une longue attente juste après le démarrage d'une nouvelle instance correspond à cela et non à une défaillance ; consultez les journaux pour `zammad-init complete.`.
- **Travail en arrière-plan.** La récupération des e-mails, les escalades et les délais SLA nécessitent une instance active et non bridée, ce qui constitue la configuration par défaut (Lab 4). Si les tickets reçus par e-mail cessent d'arriver, vérifiez `min_instance_count`, `cpu_always_allocated` et la table `schedulers` avant de suspecter le compte de messagerie.
- **Mise à niveau.** Définissez `application_version` sur un tag `zammad/zammad` exact (Lab 3) ; `zammad-init` effectue les migrations vers l'avant au premier démarrage. Effectuez d'abord une sauvegarde (Lab 7).
- **Elasticsearch.** Un `elasticsearch_url` injoignable empêche toute nouvelle instance de devenir prête ; supprimez-le (Lab 20) pour rétablir la situation.
- **Suppression.** La destruction du déploiement supprime la base de données et les buckets (`force_destroy`). Exportez d'abord (Lab 7) si vous avez besoin des tickets. Le serveur NFS partagé et son Redis appartiennent à `Services_GCP` et sont conservés.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels bascules create_* de Services_GCP doivent être activées lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. |
| `credit_cost` | voir `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | voir `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources (par exemple, 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants du runner. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin de socket. |
| `db_user_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | voir `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multiconteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole autre que HTTP/loopback que la communication de service à service Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) au niveau de nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | voir `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal en tant que `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | voir `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (tirets → underscores). |
| `application_database_user` | voir `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | voir `"App_CloudRun Application"` | Oui | Nom lisible par l'homme pour l'interface utilisateur de la plateforme et les tableaux de bord. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `db_password_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | voir `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | voir `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se suspendre jusqu'au délai d'attente global du build. Définissez cette valeur au moins sur le temps d'exécution de la tâche du job multiplié par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | voir `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide lors du déploiement autonome. |
| `mysql_plugins` | voir `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'elle est appelée à partir d'un module wrapper, et non directement à partir de cette variable. La définition de cette variable lors du déploiement autonome de App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | voir `""` | Oui | VPC à rattacher ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | voir `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | voir `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche de texte par trigramme), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'elle est appelée à partir d'un module wrapper, et non directement à partir de cette variable. La définition de cette variable lors du déploiement autonome de App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | voir `""` | **Non** | Cible une instance spécifique au lieu de la découverte. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de Zammad sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Incrémentation de `application_version`, suivi de la nouvelle image et de la révision qu'elle produit, et observation des champs de nommage inerts |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement du processeur et de la mémoire, explication du maintien d'une instance active pour le planificateur d'arrière-plan de Zammad (récupération d'e-mails, escalades), coût de la mise en veille et répartition du trafic |
| Lab 5 — Ingress, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout d'une authentification Google devant Zammad |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et adossées à Secret Manager, et conversion automatique des valeurs portant des noms d'identifiants vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Modification de la planification de la sauvegarde de la base de données, exécution d'une sauvegarde à la demande et fonctionnement d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la politique ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparation de scripts SQL ordonnés dans un bucket et exécution de ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Association de Zammad à un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajout de buckets et d'un point de montage GCS Fuse, rôle réel du partage NFS et preuve qu'une pièce jointe de ticket survient à un redémarrage |
| Lab 12 — Backend de base de données | Identification de la base de données et de l'utilisateur réellement créés par le socle, et exécution d'une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Enchaînement de votre propre job après le job `db-init` et ajout d'un job planifié qui vérifie les réponses de Zammad |
| Lab 14 — Observabilité et santé | Ajustement des sondes de Zammad face à son démarrage lent, création d'un test de disponibilité et d'une politique d'alerte personnalisée |
| Lab 20 — Paramètres du module | Connexion de Zammad à un cluster Elasticsearch pour la recherche textuelle et lecture du câblage |
| Lab 21 — Cache Redis | Identification exacte des variables Redis injectées par le module et impact de la configuration de `redis_auth` sur celles-ci |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activation de la journalisation d'audit détaillée, tentative de mise en place d'un périmètre VPC-SC et vérification de sa création effective |
