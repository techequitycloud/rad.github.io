---
title: "Hasura on Cloud Run — Lab Guide"
description: "Hands-on lab: deploy Hasura on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

<!-- translated-from: docs/labs/Hasura_CloudRun.md @ ce7fdd13 sha256:c1c3f049f902 -->

# Hasura sur Cloud Run — Guide de lab {#hasura-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Hasura_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 35 à 45 minutes, la plus grande partie étant l'attente du premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

Hasura GraphQL Engine est un serveur open-source qui fournit instantanément une API GraphQL (et REST) avec des autorisations basées sur les rôles au-dessus d'une base de données PostgreSQL, et sert une console d'administration pour suivre les tables et rédiger les autorisations. Le module **Hasura sur Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) écoutant sur le port 8080, adossé à Cloud SQL pour PostgreSQL 15. C'est une fine surcouche : les éléments spécifiques à Hasura proviennent de la configuration de l'application Hasura partagée — une image personnalisée construite `FROM hasura/graphql-engine:v2.51.11` dont le point d'entrée assemble `HASURA_GRAPHQL_DATABASE_URL` et `HASURA_GRAPHQL_METADATA_DATABASE_URL` à partir des variables `DB_*` de la plateforme au démarrage, le job `db-init` qui crée le rôle et la base de données, un secret d'administration généré de 32 caractères injecté en tant que `HASURA_GRAPHQL_ADMIN_SECRET`, et `HASURA_GRAPHQL_ENABLE_CONSOLE = "true"`. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun. Hasura conserve l'intégralité de son état (vos données et son propre catalogue de métadonnées) dans cette unique base de données PostgreSQL ; le module ne crée aucun bucket d'application, aucun montage NFS et aucun Redis.

Ce lab consiste à exploiter **le module Cloud Run et la plateforme Google Cloud**, et non les fonctionnalités GraphQL d'Hasura. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion à la console Hasura. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → inverser.
- **Partie 3 — Exploiter, observer, dépannage, suppression (Tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Hasura avec les valeurs par défaut, ouvrir la console avec le secret d'administration et trouver chaque ressource créée | 30 à 40 min | Référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Hasura sous son propre compte de service au lieu de celui partagé par le locataire | 20 à 25 min | Non | Clôture (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'app, épingler un tag v2 `hasura/graphql-engine` différent et tracer la nouvelle image et révision qu'il produit | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur/la mémoire, supprimer les démarrages à froid (et maintenir les boucles de déclenchement d'Hasura en cours d'exécution si vous les utilisez), et répartir le trafic entre les révisions | 30 à 40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut atteindre l'URL `run.app` et placer la connexion Google devant la console et l'API Hasura | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et Secret Manager, observer le déplacement automatique d'une variable nommée d'après un identifiant dans Secret Manager, et libeller/annoter le service | 20 à 30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20 à 30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer l'autorisation binaire (Binary Authorization) et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données Hasura | 20 à 30 min | Non | Un bucket et deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Hasura derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un montage GCS Fuse, et prouver qu'un fichier qui y est écrit survit à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants d'Hasura, voir quels paramètres les nomment réellement, et exécuter une rotation automatique des mots de passe de bout en bout | 30 à 40 min | Faible | Aucune |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Conserver le job `db-init` du module tout en ajoutant le vôtre, ajouter un job planifié et un service frère, et prouver que le service frère n'est accessible que via le VPC | 30 à 40 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes `/healthz` d'Hasura, créer un test de disponibilité sur un chemin que le frontal ne masque pas, et ajouter une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Restreindre le trafic entrant (ingress), router tout le trafic sortant via le VPC et différencier les trois erreurs 404 de Cloud Run | 20 à 30 min | Non | Aucune |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Voir quelles variables Redis le module injecte, et pourquoi Hasura ne les lit pas | 10 à 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |
| [Lab 99](#lab-99--module-settings-group-99) | 99 | Accorder au compte de service d'exécution un rôle de projet supplémentaire et le relire | 10 min | Non | Aucune |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Hasura à partir de la plateforme RAD, récupérer son secret d'administration, ouvrir la console et localiser chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé pour vous par RAD, guère plus que le nom du locataire et la région). Toutes les autres données — y compris l'ensemble des labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `ADMIN`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et soumettez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour (Update-safe ou non).** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** déclenche un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'*Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérification par lecture de l'objet déployé.** Un apply réussi indique seulement que Terraform s'est terminé. Chaque étape de *Verify* lit le service, le job, le bucket, le secret ou la règle en direct, ou teste l'point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Hasura (Cloud Run)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme construit l'image Hasura dans Cloud Build (`FROM hasura/graphql-engine:v2.51.11` plus le point d'entrée), crée le mot de passe de la base de données et le secret administrateur, exécute le job `db-init` (il crée le rôle et la base de données) et démarre le service. Au premier démarrage, Hasura crée son catalogue de métadonnées dans la base de données avant de répondre. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la construction de l'image monopolisent l'essentiel du temps ; les deux sont ignorés lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~hasura" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La ligne de base avec les valeurs par défaut : 1 vCPU / 512 Mio, passage à l'échelle à zéro (`min_instance_count = 0`), jusqu'à trois instances, facturation du processeur basée sur les requêtes, sonde de démarrage HTTP et sonde de vivacité HTTP sur `/healthz` (port 8080), socket Cloud SQL monté sur `/cloudsql`, aucun partage NFS (`enable_nfs = false`), aucun Redis, aucun bucket d'application (`storage_buckets = []`) — uniquement le bucket de sauvegardes du socle, `gcs-$SERVICE-backups` — et un export quotidien de la base de données à 02:00 UTC. Le service est public (`ingress_settings = "all"` et le socle accorde le rôle d'invocateur à `allUsers`), de sorte que le secret administrateur constitue le seul rempart entre Internet et la console.

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par ex. 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite est fixée par la limite de 30 caractères des ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez qu'Hasura est en cours d'exécution. **N'utilisez pas `/healthz` de l'extérieur** : le frontal de Cloud Run répond lui-même à ce chemin avec la page 404 de Google, ce qui provoque un échec depuis votre poste de travail même lorsque Hasura est sain. Utilisez les chemins que le frontal transmet :

   ```bash
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$SERVICE_URL/"   # a 302 redirect
   curl -s "$SERVICE_URL/v1/version"; echo                                       # Hasura's version JSON
   ```

   *`/` répondant par 302 et `/healthz` ne répondant pas de manière externe ont été observés lors du déploiement de référence du 15-08-2026.* `/v1/version` est l'point de terminaison de version non authentifié d'Hasura ; il n'a pas été mesuré dans cet enregistrement. Aucun de ces chemins ne prouve à lui seul que la base de données fonctionne — la requête GraphQL de l'étape 3 le fait.

2. Récupérez le secret administrateur. Vous en avez besoin pour la console et pour chaque appel d'API GraphQL ou de métadonnées ; il est généré une seule fois et stocké dans Secret Manager :

   ```bash
   ADMIN_SECRET_NAME=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~hasura-admin-secret" --format="value(name)" --limit=1)
   ADMIN=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET_NAME" --project="$PROJECT")
   ```

3. Ouvrez `$SERVICE_URL/console` dans un navigateur et collez le secret administrateur lorsqu'Hasura le demande. La console s'ouvre sur l'onglet **Data**, connectée à votre base de données Cloud SQL en tant que source `default`. Pour prouver le aller-retour avec la base de données depuis la ligne de commande, créez une table, suivez-la et interrogez-la :

   ```bash
   curl -s "$SERVICE_URL/v2/query" -H "x-hasura-admin-secret: $ADMIN" -H 'Content-Type: application/json' \
     -d '{"type":"run_sql","args":{"source":"default","sql":"CREATE TABLE IF NOT EXISTS lab_todos (id serial PRIMARY KEY, title text); INSERT INTO lab_todos (title) VALUES (\u0027ship the lab\u0027);"}}'; echo
   curl -s "$SERVICE_URL/v1/metadata" -H "x-hasura-admin-secret: $ADMIN" -H 'Content-Type: application/json' \
     -d '{"type":"pg_track_table","args":{"source":"default","table":"lab_todos"}}'; echo
   curl -s "$SERVICE_URL/v1/graphql" -H "x-hasura-admin-secret: $ADMIN" -H 'Content-Type: application/json' \
     -d '{"query":"{ lab_todos { id title } }"}'; echo
   ```

   Le dernier appel doit renvoyer votre ligne. Répétez-le **sans** l'en-tête `x-hasura-admin-secret` : Hasura le refuse, car le module définit toujours un secret administrateur et ne configure aucun rôle non authentifié. *Rien de tout cela n'a été exécuté dans la ligne de base réutilisée.*

4. Voyez ce que la ligne de base a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~hasura" --format="value(name)"
   # the DB password plus secret-<tenant><hash>-hasura-admin-secret
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'].startswith(('HASURA_','DB_'))})"
   ```

   Attendez-vous à `HASURA_GRAPHQL_ENABLE_CONSOLE = true`, `HASURA_GRAPHQL_ADMIN_SECRET` en tant que référence de secret, `DB_HOST` = le répertoire de sockets `/cloudsql/<project>:<region>:<instance>`, et `DB_NAME` / `DB_USER` = les noms préfixés par le locataire créés par le socle (et non `hasura`). Les deux valeurs `HASURA_GRAPHQL_*DATABASE_URL` ne se trouvent pas dans la révision : le point d'entrée les construit au démarrage, sous la forme de socket `postgres://user:pass@/db?host=/cloudsql/…`.

   **Traitez le secret administrateur comme le mot de passe root.** Il accorde un accès complet à chaque table et à l'API de métadonnées. Quiconque le possède peut modifier les autorisations ou supprimer des données ; placez IAP devant la console (Lab 5) si plus de quelques personnes ont besoin de l'URL.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Hasura sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire (Owner) de projet seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs ayant reçu un accès IAM au projet et ajoutés en tant que destinataires pour les alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement de compte sur un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une règle de refus IAM (IAM deny) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet à ces ressources. Nécessite dedicated_service_account_id. Le déployeur a besoin des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources isolées de cette application lorsque fence_enabled est activé : quiconque déploie l'application, ainsi que les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "api" } # lowercase keys/values
dedicated_service_account_id = "hasura-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et à la création du compte dédié (créé lors de la première utilisation), à des canaux de notification et trois règles d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: hasura-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~hasura-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Hasura still reaches its secrets and database under the new identity
curl -s "$SERVICE_URL/v1/graphql" -H "x-hasura-admin-secret: $ADMIN" -H 'Content-Type: application/json' \
  -d '{"query":"{ __typename }"}'; echo     # expect {"data":{"__typename":"query_root"}}
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, ce qui l'empêche de lire les identifiants d'une autre application.
- Lisez la règle IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$ADMIN_SECRET_NAME" --project="$PROJECT"`.
- **Barrière (guide en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan commence par sonder les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **le plan échoue** avec un message indiquant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une règle de refus (deny policy) qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte tous les jobs et le service ; effectuez cette opération lors d'une période creuse. Vider ce champ replace Hasura sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` correspond à de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé lors de l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre la mise à jour d'une version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"hasura"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. (ex. : 'hasura', 'hasura-analytics') |
| `application_display_name` | `"Hasura"` | Yes | Nom explicite de l'application. Affiché dans l'interface utilisateur de la plateforme et dans la console Cloud Run. (ex. : 'Hasura', 'Hasura Analytics') |
| `application_description` | `"Hasura GraphQL Engine on Cloud Run"` | Yes | Brève description de l'objectif de l'application. (ex. : 'Hasura on Cloud Run') |
| `application_version` | `"v2.51.11"` | Yes | Tag de version pour l'image hasura/graphql-engine. 'latest' suit la version v2 et est ré-associé à un tag v2.x épinglé lors du build (ex. : 'v2.51.11', 'latest'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Hasura (lab)"                  # free text, safe to change any time
application_description  = "Hasura GraphQL API — lab walkthrough"
application_version      = "<a v2 tag>"                    # a different v2.x tag from hub.docker.com/r/hasura/graphql-engine/tags
```

`application_version` est transmis au Dockerfile en tant qu'argument de build `HASURA_VERSION`, de sorte que l'image est reconstruite `FROM hasura/graphql-engine:<your tag>`. La valeur `latest` est réécrite vers la version épinglée `v2.51.11` lors du build, car le module est conçu pour Hasura v2.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** (update) en mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/hasura:<your tag> (or @sha256 digest of it)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect your tag

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

`curl -s "$SERVICE_URL/v1/version"` indique désormais la nouvelle version, et la requête `lab_todos` de la tâche 2 renvoie toujours sa ligne : les données et métadonnées de Hasura résident dans PostgreSQL, elles survivent donc à une nouvelle révision. Le passage d'une version de Hasura à une autre migre le catalogue de métadonnées au démarrage ; effectuez d'abord une sauvegarde (Lab 7) et ne passez pas à un tag v3 — cette image et ce point d'entrée (entrypoint) sont écrits pour la v2.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et relancez l'apply : l'image est étiquetée `latest` mais construite à partir de `v2.51.11`, de sorte que le tag ne vous apprend rien sur le contenu. Lisez plutôt le **condensé (digest)** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`) et la version en cours d'exécution à partir de `/v1/version`.
- Relancez l'apply avec la *même* version : aucun build ni aucune révision ne sont créés — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans chaque nom de ressource ; toute modification crée un tout nouveau service, une nouvelle base de données, de nouveaux buckets et secrets, tout en abandonnant ou en détruisant les anciens.
- `application_name` et `tenant_id` combinés doivent respecter la limite de 63 caractères pour les noms — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Hasura"` et `application_description = "Hasura GraphQL Engine on Cloud Run"`. Laissez `application_version` sur le nouveau tag ou remettez-le à `v2.51.11` (ce qui déclenchera un nouveau build). Rétrograder Hasura à travers une version qui a migré son catalogue de métadonnées n'est pas garanti de fonctionner ; restaurez plutôt la sauvegarde que vous avez effectuée.

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Hasura, supprimer les démarrages à froid, décider si son traitement de déclencheurs en arrière-plan a besoin de CPU entre les requêtes et déployer en toute sécurité avec le fractionnement du trafic.

**Vous allez :** augmenter le CPU et la mémoire · passer à un CPU toujours alloué et à une instance de chaud · autoriser une seconde instance · tagger et fractionner le trafic entre les révisions · voir quels champs de runtime sont actifs.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` avec un CPU toujours alloué facture une instance 24 h/24 (environ 40 $ de plus par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Contrôle si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Hasura. |
| `container_image_source` | `"custom"` | **Non** | Détermine la provenance de l'image de conteneur. Utilisez 'custom' (par défaut) pour build une image wrapper via Cloud Build avec mappage automatique de DB_* vers DATABASE_URL, ou 'prebuilt' pour déployer directement l'image officielle Hasura (nécessite une configuration manuelle de DATABASE_URL). |
| `container_image` | `"ghcr.io/hasura-software/hasura"` | Oui | URI complet de l'image de conteneur à déployer. Par défaut, l'image officielle Hasura depuis le registre GitHub Container Registry. Remplacez pour utiliser une image personnalisée ou une copie mise en miroir (par ex. 'us-docker.pkg.dev/my-project/my-repo/hasura:latest'). |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est 'custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" &#125;. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de téléchargement de GitHub Container Registry en production. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par ex. '1000m', '2000m'). |
| `memory_limit` | `"512Mi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur (par ex. '512Mi', '1Gi', '2Gi'). |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run. Définissez sur 0 pour activer le scale-to-zero. Plage valide : 0–1000. |
| `max_instance_count` | `3` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1–1000. |
| `container_port` | `8080` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Hasura utilise le port 8080 par défaut. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le HTTP/1.1 standard ou 'h2c' pour le HTTP/2 cleartext. |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes autorisée par Cloud Run pour une seule requête. Plage valide : 0–3600 (par ex. 300). |
| `cpu_always_allocated` | `false` | Oui | Lorsque défini sur true, le conteneur conserve son CPU entre les requêtes (facturation basée sur l'instance). Par défaut à false : le CPU n'est facturé que pendant le traitement d'une requête, ce qui coûte moins cher. Hasura ne fonctionne sans requête que si vous utilisez des déclencheurs d'événements, des déclencheurs cron, des événements planifiés ou des actions asynchrones ; avec la valeur par défaut, ceux-ci attendent la requête suivante. Pour que le travail s'exécute à l'heure, définissez ceci sur true et min_instance_count sur 1 ; cela entraîne le coût d'un conteneur toujours en cours d'exécution. |
| `enable_cloudsql_volume` | `true` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix pour les connexions par socket à Cloud SQL. Le point d'entrée résout automatiquement les chemins de sockets vers TCP localhost. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté (par ex. '/cloudsql'). |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource de service Cloud Run. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU for heavier query planning
memory_limit         = "1Gi"     # headroom above the 512 MiB default (gen2's floor)
cpu_always_allocated = true      # only needed if you use event, cron or scheduled triggers (see below)
min_instance_count   = 1         # no cold starts
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600       # long-running queries and subscriptions
service_labels       = { tier = "api" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

**`container_build_config`** (également dans ce groupe) est la recette Cloud Build pour l'image personnalisée. Le wrapper force `enabled = true`, `dockerfile_path = "Dockerfile"` et `context_path = "."` (le répertoire `scripts` de la configuration Hasura) quel que soit ce que vous saisissez, et la configuration Hasura fournit `build_args = { HASURA_VERSION = … }`. Il n'y a rien d'utile à modifier ici ; le `application_version` du lab 3 est la méthode pour choisir la version d'Hasura.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 1Gi`, `minScale: '1'`, `maxScale: '2'`, `cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre libellé et votre annotation. Confirmez ensuite qu'une instance reste au chaud : attendez 20 minutes sans trafic et chronométrez une requête — elle doit répondre en bien moins d'une seconde au lieu de subir un démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/version"
```

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / canary.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur la précédente, avec un tag stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, font échouer le plan.
- **Travail en arrière-plan.** Une API GraphQL simple ne fait rien entre les requêtes, c'est pourquoi le module utilise par défaut un CPU basé sur les requêtes et un scale-to-zero. Les **event triggers** (déclencheurs d'événements), **cron triggers** (déclencheurs cron) et **scheduled events** (événements planifiés) d'Hasura sont différents : le moteur lui-même interroge la base de données pour rechercher les tâches à exécuter en arrière-plan. À `min_instance_count = 0`, aucune instance n'existe après environ 15 minutes d'inactivité, donc rien ne se déclenche ; avec un CPU basé sur les requêtes, une instance chaude est bridée entre les requêtes. Si vous les utilisez, conservez `min_instance_count = 1` et `cpu_always_allocated = true`.
  Les actions asynchrones attendent de la même manière. Cela n'a pas été mesuré sur ce module.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour voir la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` ne peut pas descendre en dessous de 512 Mio sur gen2. La mémoire d'Hasura augmente avec la taille du schéma qu'il dessert ; surveillez le graphique d'utilisation de la mémoire avant de la baisser.
- `container_port` doit rester à 8080 — le point d'entrée lance `graphql-engine serve` sur `HASURA_GRAPHQL_SERVER_PORT`, qui vaut 8080 par défaut.
- `container_image_source = "prebuilt"` ignore le build et le point d'entrée, de sorte que rien ne compose `HASURA_GRAPHQL_DATABASE_URL` ; sa valeur par défaut `container_image` (`ghcr.io/hasura-software/hasura`) n'est pas non plus l'endroit où `hasura/graphql-engine` est publié. Conservez `custom`.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du lab 14 ; revenir à 0 supprime le test de disponibilité.
- Plusieurs instances partagent une base de données de métadonnées et restent cohérentes en l'interrogeant ; la valeur par défaut de trois instances au maximum ne nécessite pas Redis.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 3
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

La réversion crée une révision supplémentaire et arrête la facturation en continu.

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Hasura et exiger une connexion Google avant quiconque n'accède à la console ou à l'API.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run (par ex. 'all', 'internal', 'internal-and-cloud-load-balancing'). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé par le réseau VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Hasura. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via l'IAP. S'applique uniquement lorsque enable_iap est défini à true (par ex. ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via l'IAP. S'applique uniquement lorsque enable_iap est défini à true (par ex. ['group:engineering@example.com']). |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (pas de configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/v1/version" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/v1/version` répond de nouveau.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/version"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à l'invite de secret administrateur de la console.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invocateur et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est intentionnel : activer l'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Hasura accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Hasura (webhooks de déclencheur d'événements, actions et schémas distants que vous configurez) via Cloud NAT. Vérifiez que le service répond toujours.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invocateur manquante ou chemin géré par le front-end (`/healthz`) ; l'erreur JSON propre à Hasura = mauvais chemin.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec l'élément `enable_cdn` du Lab 10.
- L'IAP ajoute une connexion Google devant tout, y compris `/v1/graphql`. Cela convient à la console, mais toute application cliente appelant directement l'API doit alors également présenter un jeton IAP. Hasura demande toujours son secret administrateur derrière l'IAP.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver l'IAP restaure la liaison d'invocateur public.


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · voir une variable en texte clair nommée comme un identifiant être convertie en secret · ajouter une annotation de service personnalisée et des labels de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration Hasura non sensible (par ex. &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager (par ex. &#123; APP_SECRET = "hasura-app-secret" }). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez à null pour désactiver les notifications de rotation (par ex. '2592000s' pour 30 jours). |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300 (par ex. 30). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les politiques d'organisation restreignant l'emplacement) :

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

**Mise à jour**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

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

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Remplacez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans l'élément `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.
- **Les propres paramètres de Hasura sont des variables d'environnement.** `environment_variables` est fusionné après ceux du module, vous pouvez donc les surcharger — par exemple, `{ HASURA_GRAPHQL_ENABLE_CONSOLE = "false" }` désactive la console web sur une API de production (`/console` cesse alors de diffuser), et `{ HASURA_GRAPHQL_ENABLE_TELEMETRY = "false" }` arrête la télémétrie de Hasura. Aucun des deux n'a été exécuté sur ce module.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation — et le secret administrateur Hasura n'est jamais soumis à rotation par le module.
- Ne définissez pas `HASURA_GRAPHQL_ADMIN_SECRET` vous-même : le module l'injecte déjà à partir de son propre secret.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30` et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le calendrier de sauvegarde et la rétention · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression cron définissant l'exécution du job automatisé de sauvegarde de la base de données. Laissez vide pour désactiver les sauvegardes planifiées. (ex. : '0 2 * * *' pour une exécution quotidienne à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde. (ex. : 7, 30) |
| `enable_backup_import` | `false` | **No** | Déclenche un job unique d'importation de base de données pendant le déploiement. Configurez backup_source, backup_file et backup_format avant d'activer cette option. |
| `backup_source` | `"gcs"` | **No** | Système source depuis lequel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à importer. Utilisé uniquement lorsque enable_backup_import est défini sur true. (ex. : 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. (ex. : 'sql', 'gz', 'tar', 'auto') |

#### Étape 1 — Configurer {#step-1--configure-5}

Contrairement à l'application d'exemple du socle, la configuration de Hasura n'inclut **aucun** `backup.sql`, de sorte qu'aucun élément n'attend d'être restauré dans le bucket de sauvegarde. `backup_file` est un simple nom de fichier situé à l'intérieur de `gs://gcs-$SERVICE-backups/`, et ce module le transmet bien au job d'importation.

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

Attendez-vous au nouveau calendrier, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime dans `backups/` les archives plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegarde après l'exportation. Le dump contient vos tables **ainsi que** les métadonnées de Hasura (le schéma `hdb_catalog`), car les deux résident dans la même base de données.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant des données, l'importation s'arrête et ne modifie rien. Par conséquent, effectuez un second déploiement avec un autre `application_name` et un autre `deploy_application = false`, puis copiez le fichier de sauvegarde dans son bucket de sauvegarde. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'interrompt avec l'erreur *"already has … tables, so the backup was not restored"* (contient déjà des tables, la sauvegarde n'a donc pas été restaurée) et la mise à jour échoue. Définissez `enable_backup_import = false` et relancez la mise à jour.
- `backup_file` est un nom de fichier, et non un URI. Un nom incorrect fait échouer le job d'importation, et par conséquent l'apply.
- Les métadonnées de Hasura (tables suivies, relations, autorisations) sont restaurées avec le dump. Si vous avez uniquement besoin des métadonnées, l'exportation/importation de métadonnées intégrée à la console Hasura constitue un outil plus léger.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses actions (et ses limites), et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire ce paramètre depuis le service et ses composants associés · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portée `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur (trigger) Cloud Build qui compile et déploie automatiquement l'application lorsqu'un code est poussé (push) sur le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application Cloud Build GitHub. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée du déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est défini sur true. |
| `enable_cloud_deploy` | `false` | **No** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est défini sur true. La suppression d'une étape de la liste entraîne la suppression de la base de données et des buckets associés à cette étape. |
| `cicd_enable_cloud_deploy` | `false` | Yes | Détermine si le déclencheur Cloud Build CI/CD crée des releases Google Cloud Deploy (true) ou met à jour directement le service Cloud Run (false). |
| `enable_binary_authorization` | `false` | **No** | Signe l'image conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique l'exige via des attestations. La politique s'applique à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (sans configuration externe) :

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de l'application, ainsi qu'à un nouveau build (et révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Règles de garde.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent lors du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images sont refusées uniquement lorsque la politique du projet exige des attestations ; ce paramètre est défini dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le token GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false` et `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données Hasura dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont s'exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts. Ce module ne crée aucun bucket d'application, vous devez donc en créer un au préalable (indiqué à l'étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Cloud Run utilisé pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une machine virtuelle NFS GCE existante à utiliser. Laissez vide pour la découvrir automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la machine virtuelle NFS GCE intégrée. L'ID de déploiement est ajouté pour garantir l'unicité. (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_volume_name`, `nfs_instance_name` et `nfs_instance_base_name`** se trouvent également dans ce groupe.
Ils nomment le volume NFS et choisissent le serveur NFS qui serait monté sur `nfs_mount_path`.
Hasura s'exécute avec `enable_nfs = false`, aucun d'entre eux n'a donc d'effet à moins d'activer le NFS
(Lab 11) ; conservez leurs valeurs par défaut.

#### Étape 1 — Configurer {#step-1--configure-7}

Créez un bucket et déposez-y deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue de manière explicite. Ils utilisent leur propre table ; Hasura ne l'expose que si vous la suivez :

```bash
gcloud storage buckets create "gs://$SERVICE-lab-sql" --project="$PROJECT" --location="$REGION"
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SERVICE-lab-sql/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<service>-lab-sql"      # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Crée et exécute le job `$SERVICE-custom-sql` (~2–3 min) ; l'apply échoue si un script échoue.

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

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- Laissez le schéma `hdb_catalog` tranquille : il s'agit du catalogue de métadonnées de Hasura, et Hasura en est propriétaire.
- Suivez `lab_order` dans la console (**Data → Untracked tables → Track**) pour voir une table créée par script apparaître dans l'API GraphQL.
- `use_root = true` exécute du SQL arbitraire avec des privilèges étendus à l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et effacez le bucket/chemin ; faites un apply. Supprimez le bucket que vous avez créé : `gcloud storage rm -r "gs://$SERVICE-lab-sql"`. La table `lab_order` reste dans la base de données ; supprimez-la depuis l'onglet SQL de la console si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Hasura derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application Web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à
Hasura sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une stratégie Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS mondial. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaines personnalisés à associer à l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est à true. (ex. : ['analytics.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Lorsqu'il est défini sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé en interne (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé en interne (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 (valeur de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Hasura through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/v1/version"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/v1/version?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/v1/version?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/version"                         # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un bannissement basé sur le taux, et les deux URLs de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `hasura.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["hasura.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/v1/version" | grep -i location`.
- Le CDN n'apporte pas grand-chose ici : les appels GraphQL sont des requêtes `POST`, que Cloud CDN ne met jamais en cache, de sorte que seules les réponses `GET` pouvant être mises en cache (le cas échéant) sont servies depuis la périphérie.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- Une fois Cloud Armor activé, l'URL `run.app` est fermée : ouvrez la console à
  `https://$LB_HOST/console` et pointez les clients API vers `https://$LB_HOST/v1/graphql`.
- Les règles préconfigurées d'injection SQL inspectent le corps des requêtes. Une requête GraphQL légitime ou un
  appel `run_sql` contenant du texte de type SQL peut être bloqué avec une erreur 403 ; cela n'a pas été mesuré sur
  Hasura. Si cela se produit, lisez les journaux de requêtes de la règle avant d'assouplir une règle.
- Le test de disponibilité (Lab 14) se déplace vers le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas CDN et IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un compartiment (bucket) et un montage GCS Fuse, et prouver qu'un fichier qui y est écrit survit à une révision.

**Vous allez :** ajouter un compartiment · le monter avec GCS Fuse · effectuer une séquence écriture-redémarrage-lecture sur le compartiment.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les compartiments GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des compartiments GCS à provisionner en même temps que le déploiement Hasura. Hasura ne nécessite pas de stockage de fichiers ; conservez la valeur par défaut sauf si vous avez besoin de compartiments supplémentaires. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. (ex. : '/mnt/nfs') |
| `gcs_volumes` | `[]` | **Non** | Liste des compartiments GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

**Où Hasura stocke ses données.** Dans PostgreSQL — vos tables et les propres métadonnées d'Hasura.
La configuration d'Hasura ne crée aucun compartiment ni volume, `storage_buckets` a pour valeur par défaut `[]`, et
`enable_nfs` a pour valeur par défaut `false`. Les compartiments et montages que vous ajoutez ici sont destinés à votre propre usage ; Hasura
ne les lit jamais lui-même.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
```

**Écriture-redémarrage-lecture.** Écrivez un objet dans le compartiment, forcez une nouvelle révision et confirmez que
l'objet est toujours présent :

```bash
echo "lab file $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"     # the same text
```

Le point de montage est le compartiment, le contenu survit donc à chaque révision. (La **Mise à jour** (Update) suivante
supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les compartiments avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Supprimer une entrée de `storage_buckets` supprime ce compartiment et son contenu (`force_destroy`
  a pour valeur par défaut true).
- Activer `enable_nfs` n'est pas sécurisé pour les mises à jour et n'a pas été testé sur ce module ; Hasura n'utilise
  pas de partage.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et le montage supplémentaire.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** identifier la base de données d'Hasura, voir quels paramètres la nomment réellement et faire pivoter son mot de passe automatiquement sans perturber Hasura.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de dispatch) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Hasura nécessite PostgreSQL. (ex. : 'POSTGRES_15') |
| `application_database_name` | `"hasura"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (ex. : 'hasura') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"hasura"` | Oui | Nom de l'utilisateur de base de données créé pour l'application Hasura. (ex. : 'hasura') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Elle régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run. (ex. : 90) |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité. (ex. : 'app-sql') |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données aux côtés du DB_PASSWORD standard. Laissez vide pour n'utiliser que DB_PASSWORD. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données aux côtés du DB_HOST standard. Laissez vide pour n'utiliser que DB_HOST. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données aux côtés du DB_USER standard. Laissez vide pour n'utiliser que DB_USER. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données aux côtés du DB_NAME standard. Laissez vide pour n'utiliser que DB_NAME. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données aux côtés du DB_PORT standard. Laissez vide pour n'utiliser que DB_PORT. |
| `service_url_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run aux côtés du CLOUDRUN_SERVICE_URL standard. Laissez vide pour n'utiliser que CLOUDRUN_SERVICE_URL. |
| `enable_postgres_extensions` | `false` | Oui | Permet l'installation des extensions PostgreSQL répertoriées dans postgres_extensions après le provisionnement de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `enable_mysql_plugins` | `false` | Oui | Permet l'installation de plugins MySQL. Non applicable à Hasura (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non applicable à Hasura (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste de plugins de base de données. |

**Ce qu'Hasura lit réellement.** Le point d'entrée construit les deux chaînes de connexion à partir de `DB_HOST`,
`DB_PORT`, `DB_USER`, `DB_PASSWORD` et `DB_NAME`. Les alias ci-dessous ajoutent des noms *supplémentaires* en plus
de ceux-ci ; Hasura les ignore, ils ne sont donc utiles que pour comprendre le mécanisme (ou pour un sidecar
personnel). `application_database_name` et `application_database_user` sont inerts, comme l'indiquent
leurs descriptions. `enable_postgres_extensions` / `postgres_extensions` installent des extensions dans
la base de données d'Hasura via le job d'extensions du socle (*vérifié sur Wikijs_CloudRun
(exécuté à titre d'exemple le 2026-11-18)*, non exécuté ici) ; Hasura n'en a besoin d'aucun.
`enable_mysql_plugins` et `mysql_plugins` ne font rien pour une base de données PostgreSQL.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_user_env_var_name     = "MYAPP_DB_USER"
db_name_env_var_name     = "MYAPP_DB_NAME"
db_port_env_var_name     = "MYAPP_DB_PORT"
db_password_env_var_name = "MYAPP_DB_PASSWORD"
service_url_env_var_name = "APP_PUBLIC_URL"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (Update). Ajoute les alias (nouvelle révision) et le job de rotation, le service de dispatch, le déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_|APP_PUBLIC_URL"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `MYAPP_DB_HOST = <private IP>` (égal à `DB_IP`). **Ils diffèrent intentionnellement** : une application connectée à l'alias se connecte en TCP sur l'IP privée et nécessite `sslmode=require` ; une application lisant `DB_HOST` utilise le socket. `MYAPP_DB_PASSWORD` est une référence secrète.

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version `ENABLED`, l'ancienne étant
`DISABLED` (conservée pour le retour arrière). Hasura lit le mot de passe une seule fois, lorsque le point d'entrée construit sa
chaîne de connexion, de sorte qu'une instance en cours d'exécution conserve les anciennes informations d'identification dans son pool de connexions. Forcez
une nouvelle instance — appliquez une **Mise à jour** (Update) avec une modification anodine (par ex.
`environment_variables = { ROTATION_CHECK = "1" }`) — puis exécutez à nouveau la requête GraphQL de la tâche 2 ;
elle doit toujours renvoyer la ligne. Le test de référence a montré que rien ne redémarre le consommateur à
votre place, ne sautez donc pas l'étape du redémarrage.

La rotation s'exécute également selon son propre calendrier : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `application_database_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé. Un bloc de validation sur une variable ne prouve pas qu'elle est consommée.
- `database_type = "NONE"` avec `enable_cloudsql_volume` toujours `true` échoue lors du plan (plan) : lisez l'erreur et n'allez pas plus loin — Hasura ne peut pas fonctionner sans PostgreSQL.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données détient toujours l'ancien mot de passe. Pour récupérer la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type` sur un déploiement en cours d'exécution.** Le formulaire l'autorise, mais la base de données de métadonnées d'Hasura doit être PostgreSQL et le point d'entrée ne construit que des URLs `postgres://`.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à une tentative non-SSL de psql, et non à un défaut TLS — corrigez les informations d'identification.

#### Rétablir {#revert-10}

Remettez les six champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** conserver le job de base de données du module lorsque vous ajoutez le vôtre, et exécuter des tâches en parallèle du service principal (un job planifié, un service Cloud Run compagnon et un sidecar intégré à la révision), en démontrant comment joindre ce compagnon.

**Vous allez :** ajouter un job déclenché par Cloud Scheduler · déployer un service compagnon et voir son URL injectée · ajouter un conteneur sidecar · prouver que le compagnon est joignable depuis l'intérieur du VPC.
**Temps :** 30 à 40 min · **Coût :** faible (un service supplémentaire, passage à zéro) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. Hasura exécute les migrations Prisma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées sous forme de jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Yes | Liste de services Cloud Run additionnels déployés aux côtés de l'application principale. |

**Vos propres jobs s'exécutent à côté de celui intégré.** La configuration Hasura
fournit un job, `db-init` (image `postgres:15-alpine`, script
`scripts/create-db-and-user.sh`), qui crée le rôle et la base de données. La mention des
migrations Prisma dans la description est erronée — Hasura n'utilise pas Prisma ; il crée lui-même
son catalogue de métadonnées au démarrage. Vous n'avez pas besoin de le répéter ; seul un job
nommé lui-même `db-init` le remplace :

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
```

Un chemin relatif `script_path` est résolu à l'intérieur du répertoire de la configuration Hasura. *Les jobs d'initialisation fournis par le module sont vérifiés lors du `Odoo_CloudRun` ; cette réaffirmation n'a pas été exécutée ici.*

#### Étape 1 — Configurer {#step-1--configure-11}

Obtenez d'abord le format de la future URL du compagnon : c'est `https://$SERVICE-api-$PROJECT_NUMBER.$REGION.run.app`. Affichez-la et collez-la dans le job cron ci-dessous :

```bash
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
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

vpc_egress_setting = "ALL_TRAFFIC"   # Group 5 — REQUIRED for the internal-only sibling to be reachable (see Watch out for)
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Crée le service compagnon, le job cron et son déclencheur dans le planificateur, ainsi qu'une nouvelle révision à deux conteneurs du service principal (~4-6 min).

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

Depuis votre station de travail, le compagnon n'est **pas** joignable — il est strictement interne : `curl -s -o /dev/null -w "%{http_code}\n" "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"` renvoie 404.

#### Pour aller plus loin {#explore-further-11}

- Définissez `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` (la valeur par défaut), réappliquez et relancez le job : il affiche désormais `SIBLING_HTTP=404`. L'URL injectée est le nom d'hôte public `run.app` du compagnon. Par conséquent, avec l'accès sortant par plages privées, l'appel n'entre jamais dans le VPC et le compagnon strictement interne le rejette.
- Définissez `paused = true` sur le job cron et confirmez que l'état du planificateur devient `PAUSED` tandis que le job reste exécutable manuellement.

#### Points de vigilance {#watch-out-for-11}

- Les jobs d'initialisation s'exécutent une fois par apply, avant le service ; les jobs cron s'exécutent selon un calendrier et ne bloquent jamais l'apply.
- Hasura ne lit pas `API_URL`. Pour appeler le compagnon depuis Hasura, enregistrez-le comme gestionnaire d'action (action handler) ou schéma distant (remote schema) dans la console, en utilisant l'URL injectée.
- `additional_services` héritent de `cpu_always_allocated` ; avec un processeur toujours actif (always-on), ils ont besoin d'au moins 1 000 m / 512 Mo (valeurs par défaut).
- Dans les chaînes HCL, `%{` initie une directive de modèle — protégez-la sous la forme `%%{`.
- Un sidecar avec `mount_nfs = true` monte le partage à **son propre** `nfs_mount_path` (par défaut `/data/db`), et non au chemin du conteneur principal.

#### Revenir en arrière {#revert-11}

```hcl
additional_services   = []
additional_containers = []
cron_jobs             = []
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
```

Définissez également `initialization_jobs = []`, afin que le propre `db-init` du module soit utilisé à nouveau. Le service compagnon, le job et le déclencheur sont supprimés, et la révision principale revient à un seul conteneur.

---

### Lab 14 — Observabilité & Santé (Group 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Hasura, configurer un test de disponibilité (uptime check) qui vous alerte par notification, et ajouter votre propre
> alerte sur les métriques.

**Vous allez :** inspecter et ajuster les sondes en cours d'exécution · créer un test de disponibilité sur `/v1/version` ·
ajouter une alerte sur le volume de requêtes.
**Temps :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. Hasura expose /healthz pour les vérifications de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité (uptime check) Google Cloud Monitoring. Exemple : &#123; enabled = true, path = "/healthz", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte basées sur un seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run transmise à Hasura_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) Cloud Run transmise à Hasura_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont pris en compte.** `startup_probe` et `liveness_probe` sont transmis à la
configuration Hasura et atteignent la révision (tous deux en HTTP sur `/healthz`, port 8080). `startup_probe_config`
et `health_check_config` ne sont pas utilisés par ce module : les modifier ne change rien.

**`uptime_check_config` a pour valeur par défaut `/healthz` — ne conservez pas ce chemin.** Les sondes appellent le
conteneur directement, mais un test de disponibilité passe par le frontal (front end) de Cloud Run, qui répond
lui-même à `/healthz` par un code 404. Activer le test avec son chemin par défaut génère une vérification qui
échouera indéfiniment sur un service sain.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/v1/version", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "hasura-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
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

Résultat attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/v1/version` ciblant l'hôte du service (ou le nom d'hôte
de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-hasura-request-volume`. Dans la console,
**Monitoring → Uptime checks** montre que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est intentionnel — un
  test ciblant un service à mise à l'échelle à zéro (scale-to-zero) le déclarera soit hors service pendant son sommeil, soit le maintiendra éveillé en le facturant silencieusement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — confirmant ainsi quels champs
  sont pris en compte.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Le point de terminaison `/healthz` de Hasura renvoie une erreur tant que le moteur ne peut pas joindre sa base de données de métadonnées. Par conséquent,
  les sondes détectent également une perte de connexion à la base de données. Prévoyez une tolérance généreuse pour la sonde de démarrage (30
  échecs × 10 s) : le premier démarrage crée le catalogue de métadonnées avant que `/healthz`
  ne réponde.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Revenir en arrière {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/healthz" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

### Lab 15 — Accès et réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** contrôler qui peut accéder au service et comment il se connecte à l'extérieur, et interpréter correctement les erreurs 404 de Cloud Run.

**Vous allez :** restreindre l'accès entrant au réseau interne et observer la page 404 correspondante · acheminer tout le trafic sortant via le VPC · épingler le réseau par son nom · découvrir les trois formes de 404.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_name` | `""` | Yes | VPC à rattacher ; vide = découvrir le réseau `Services_GCP`. |

#### Étape 1 — Configurer {#step-1--configure-13}

Recherchez le réseau utilisé actuellement par le service, puis épinglez-le explicitement et restreignez l'accès entrant :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -A3 network-interfaces
```

```hcl
ingress_settings   = "internal"                  # no direct internet access
vpc_egress_setting = "ALL_TRAFFIC"               # all outbound traffic through the VPC
network_name       = "<services-gcp-network>"    # the network shown above, e.g. vpc-network-<tenant-prefix>
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Met à jour l'accès entrant du service et crée une nouvelle révision pour la modification du réseau ou du trafic sortant (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "ingress|vpc-access-egress|network-interfaces" -A2
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 404
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"     # expect <title>404 Page not found</title>
```

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été relancée sur ce module.

Trois types de 404 se présentent sous la forme « 404 sans logs de conteneur » — leur titre permet de les distinguer :

| Title | Meaning | Fix |
|---|---|---|
| Corps d'erreur JSON de Hasura (pas de titre HTML) | Le chemin n'existe pas dans Hasura | Utiliser un chemin existant |
| `Error 404 (Not Found)!!1` (page Google) | Absence de `run.invoker` pour l'appelant, ou chemin géré par le front-end (`/healthz`) | Vérifier `gcloud run services get-iam-policy` ; éviter `/healthz` de l'extérieur |
| `404 Page not found` | L'accès entrant a rejeté la requête (interne uniquement) | Appeler depuis l'intérieur du VPC ou assouplir `ingress_settings` |

#### Pour aller plus loin {#explore-further-13}

- Avec l'accès entrant `internal`, ajoutez le job cron du Lab 13 pointant vers `$SERVICE_URL/v1/version` : depuis l'intérieur du VPC avec un trafic sortant `ALL_TRAFFIC`, il renvoie un code 200.
- `ALL_TRAFFIC` modifie uniquement les appels sortants de Hasura (webhooks, actions, schémas distants) ; les requêtes entrantes restent inchangées.

#### Points de vigilance {#watch-out-for-13}

- `PRIVATE_RANGES_ONLY` envoie les appels vers des adresses *publiques* (y compris l'URL `run.app` d'un autre service) directement sur Internet, en dehors du VPC. Les cibles internes uniquement les rejettent alors (Lab 13).
- `ALL_TRAFFIC` remplace l'IP sortante de l'application par l'adresse Cloud NAT du VPC.
- Épingler `network_name` à un réseau autre que `Services_GCP` désactive la découverte de la base de données partagée et du serveur NFS, et le plan échoue si l'application en a besoin.

#### Rétablir {#revert-13}

```hcl
ingress_settings   = "all"
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
network_name       = ""
```


---

### Lab 16 — Cache Redis (Groupe 16) {#lab-16--redis-cache-group-16}

> **Objectif :** examiner précisément les informations transmises par le module au conteneur concernant Redis, et comprendre pourquoi cela ne change rien pour Hasura.

**Vous allez :** lire les variables Redis injectées · modifier le port · confirmer que Hasura les ignore.
**Durée :** 10 à 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

Le moteur open source de Hasura ne dispose d'aucun paramètre Redis lisant `REDIS_HOST` ou `REDIS_URL` ; par conséquent, 
`enable_redis` ajoute uniquement des variables d'environnement que Hasura ne lit jamais. `redis_auth` (une 
variable de câblage de plateforme ici, voir l'annexe) n'est **pas transmise à la fondation par ce wrapper** ; 
sa configuration n'injecte donc rien et ne retire pas `REDIS_URL`.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Active la configuration Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Hasura ne nécessite pas Redis ; laissez sur false (faux) sauf si vous intégrez une instance Redis externe. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis injecté comme variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est défini à true (vrai). (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Injecté en tant que `REDIS_PORT`. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Crée une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-14}

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

Attendez-vous à ce que `REDIS_HOST` = l'IP de la VM NFS (la valeur de repli lorsque `redis_host` est vide), `REDIS_PORT` = 
6380 et `REDIS_URL` = `redis://<ip>:6380`. Le comportement de Hasura reste inchangé : la requête de la tâche 2 
répond exactement de la même manière. *L'injection est vérifiée sur `Odoo_CloudRun` ; non relancé sur ce module.*

#### Pour aller plus loin {#explore-further-14}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte de repli.

#### Points de vigilance {#watch-out-for-14}

- `redis_port` décrit le serveur ; il ne le modifie pas.
- Laissez `enable_redis = false` pour Hasura. En l'absence de serveur NFS dans le projet, l'hôte de repli est 
  vide et l'activer n'apporte aucun avantage.

#### Rétablir {#revert-14}

```hcl
enable_redis = false
redis_port   = "6379"
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**You will:** activer les logs d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les logs d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` doit être non vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (ex. : ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | Lorsque défini sur true, les violations VPC-SC sont enregistrées dans les logs mais ne sont pas bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Yes | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge dans le projet. |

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

**Update** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été relancée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque le contrôle VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-15}

- Lisez le secret administrateur (`gcloud secrets versions access latest --secret="$ADMIN_SECRET_NAME" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de logs (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée, et elle constitue la trace de la personne qui a récupéré la clé de votre API.

#### Points de vigilance {#watch-out-for-15}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP est absente des niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

### Lab 99 — Paramètres du module (Groupe 99) {#lab-99--module-settings-group-99}

> **Objectif :** accorder un rôle de projet supplémentaire au compte de service sous lequel Hasura s'exécute, puis vérifier cet octroi.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `additional_cloudrun_sa_roles` | `[]` | **Non** | Rôles IAM supplémentaires à accorder au compte de service Cloud Run en plus de l'ensemble standard. |

**Vous allez :** ajouter un rôle de projet · le relire · le supprimer.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

Hasura n'appelle aucune API Google par lui-même, il n'a donc besoin d'aucun rôle supplémentaire ; ce champ existe pour les wrappers dont l'application en a besoin (par exemple un gestionnaire d'actions que vous exécutez dans la même identité). Une validation refuse les rôles Owner, Editor, IAM, resource-manager, org-policy, Access Context Manager et de facturation.

#### Étape 1 — Configurer {#step-1--configure-16}

Privilégiez d'abord le compte de service dédié du lab 2 : le rôle est accordé au compte avec lequel la révision s'exécute, tandis que le compte partagé par le tenant est utilisé par toutes les applications du tenant.

```hcl
additional_cloudrun_sa_roles = ["roles/monitoring.viewer"]
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update** (~2 min). Le champ n'est pas marqué comme update-safe, le formulaire affiche donc un avertissement ; seule une liaison IAM est ajoutée.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~$SA" --format="value(bindings.role)" | grep monitoring.viewer
```

*Code uniquement ; non testé dans un test enregistré.*

#### Pour aller plus loin {#explore-further-16}

- Essayez `roles/editor` : le plan échoue avec le message de validation, avant qu'aucun changement ne soit effectué.

#### Points de vigilance {#watch-out-for-16}

- Sur le compte partagé par le tenant, supprimer un rôle de la liste ne le révoque **pas**. Supprimez-le vous-même : `gcloud projects remove-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="roles/monitoring.viewer"`.

#### Rétablir {#revert-16}

```hcl
additional_cloudrun_sa_roles = []
```

Sur un compte dédié, le rôle disparaît lors du prochain apply ; sur le compte partagé, exécutez également la commande `remove-iam-policy-binding` ci-dessus.

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données ne sont plus synchronisés (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` se relancent également à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (lab 7).

7. **Ouvrir une session de base de données** pour l'inspection ou la maintenance. L'instance partagée n'a généralement qu'une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe depuis `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service permanent (always-on) consomme le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout en continuant à comptabiliser `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU / de la mémoire. Le module crée des règles d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (lab 6) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée dans le conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y trouver des erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (lab 15) — erreur 404 de l'application, erreur 404 de Google (absence de `run.invoker` ou chemin géré par le front-end comme `/healthz`), ou erreur 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Service frère inaccessible (`404` depuis l'intérieur) :** `additional_services` sont purement internes et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (lab 13).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` — le chemin par défaut du module — via le front-end ; utilisez `/v1/version` (lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant qu'aucun changement ne soit effectué (labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → History.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, une identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de CPU Cloud Run régional est épuisé par les services permanents ; réduisez la voilure d'autres services avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (dans la même boîte de dialogue **Delete** (Supprimer)) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cela supprime tout ce que le module a créé — le service Cloud Run,
la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run
et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le Cloud SQL
partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments qui n'appartiennent pas au module — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créé(e) par le module si absent(e) | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Le bucket `$SERVICE-lab-sql` que vous avez créé et les fichiers locaux `.sql` | `gcloud storage rm -r "gs://$SERVICE-lab-sql"` ; supprimer localement |
| Lab 10 | L'enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 99 | Un rôle supplémentaire accordé au compte **partagé** `cloudrun-sa-…` | `gcloud projects remove-iam-policy-binding` (illustré au Lab 99) |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartenant à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** (Supprimer).

---

### Remarques spécifiques à Hasura pour les tâches 3 à 6 {#hasura-specific-notes-for-tasks-36}

- **Santé depuis l'extérieur.** `/healthz` est réservé aux sondes ; depuis un poste de travail, un test de disponibilité
  ou un moniteur, utilisez `/v1/version` ou une requête GraphQL (tâche 2).
- **Le réplica ne devient jamais prêt.** Lisez les logs du réplica : le point d'entrée affiche l'hôte,
  le nom et l'utilisateur de la base de données qu'il s'apprête à utiliser. Une erreur de connexion mentionnant `127.0.0.1` ou une IP privée au lieu de `/cloudsql/…` signifie que `enable_cloudsql_volume` a été désactivé ; réactivez-le.
- **`invalid x-hasura-admin-secret` ou erreurs d'accès refusé.** Relisez le secret (tâche 2, étape 2)
  et transmettez-le comme en-tête `x-hasura-admin-secret` ; la valeur ne change jamais, sauf si le secret
  lui-même est remplacé.
- **Mise à niveau d'Hasura.** Épinglez un tag v2 plus récent dans `application_version` (Lab 3). Hasura migre son
  catalogue de métadonnées au premier démarrage du nouveau réplica ; effectuez d'abord une sauvegarde (Lab 7).
- **Suppression.** La suppression du déploiement supprime la base de données Hasura — vos tables et toutes les métadonnées
  (tables suivies, relations, autorisations). Exportez les métadonnées depuis la console et effectuez un
  export de la base de données (Lab 7) au préalable si vous pensez en avoir besoin.

## Annexe — Variables de raccordement de la plateforme (Groupe 0) {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf si vous personnalisez le module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Catalogue explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit ce catalogue (et non module_services, qui est une liste lisible par l'humain pour l'interface de confirmation de déploiement) afin de déterminer quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent fidèlement (1:1) les noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle gratuite NFS+Redis de Compute Engine (create_network_filesystem) est celle que chaque déploiement automatisé reçoit ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services sur la plateforme. Métadonnées uniquement. |
| `credit_cost` | voir `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si la valeur est vraie, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Exige que le module Services_GCP soit déployé avant ce module. Lorsque cette option est vraie, le déploiement échoue au stade du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs chargés de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver l'élagage. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application de la politique Binary Authorization. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | voir `[]` | Oui | Conteneurs SIDECAR intégrés au pod, ajoutés au MÊME service Cloud Run que l'application principale (révision multiconteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole autre que HTTP/boucle locale (loopback) que le service Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrant) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur/mémoire (en option `cpu_request`, `mem_request`). |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les exécuteurs (provisioners) qui lancent des jobs via `gcloud run jobs execute --wait`, afin qu'un job bloqué fasse échouer le apply rapidement au lieu de stagner jusqu'au délai d'expiration global du build. Définissez cette valeur au moins sur le temps d'exécution du job multiplié par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | voir `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | voir `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, une copie peut toutefois être conservée dans l'état Terraform, restreignez donc l'accès à cet état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que cette valeur est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'elle est définie, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de Hasura sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommage du nom d'affichage et de la description de l'app, épinglage d'un tag `hasura/graphql-engine` v2 différent et suivi de la nouvelle image et de la révision produite |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement du CPU et de la mémoire, suppression des démarrages à froid (cold starts) (et maintien des boucles de déclenchement de Hasura si vous les utilisez), et répartition du trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout d'une connexion Google devant la console et l'API Hasura |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation du déplacement automatique d'une variable nommée d'après un identifiant vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammation de la sauvegarde de la base de données, lancement d'une sauvegarde à la demande, et identification du fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la politique associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparation de scripts SQL ordonnés dans un bucket et exécution de ceux-ci par le module sur la base de données Hasura |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placement de Hasura derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajout d'un bucket et d'un point de montage GCS Fuse, et vérification qu'un fichier écrit à cet emplacement survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Localisation de la base de données et des identifiants de Hasura, identification des paramètres qui les nomment réellement, et exécution de bout en bout d'une rotation automatique de mot de passe |
| Lab 13 — Jobs Cron, services additionnels et sidecars | Conservation du job `db-init` du module tout en ajoutant le vôtre, ajout d'un job planifié et d'un service compagnon (sibling), et vérification que le service compagnon n'est joignable que via le VPC |
| Lab 14 — Observabilité et santé | Ajustement des sondes `/healthz` de Hasura, création d'un test de disponibilité sur un chemin que le front-end ne capture pas, et ajout d'une politique d'alerte personnalisée |
| Lab 15 — Accès et réseau | Restriction de l'ingress, routage de tout l'egress par le VPC, et distinction des trois erreurs 404 de Cloud Run |
| Lab 16 — Cache Redis | Observation des variables Redis injectées par le module, et explication des raisons pour lesquelles Hasura ne les lit pas |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activation d'une journalisation d'audit détaillée et tentative de configuration d'un périmètre VPC-SC, avec vérification de sa création effective |
| Lab 99 — Paramètres du module | Attribution d'un rôle de projet supplémentaire au compte de service d'exécution et vérification de son application |
