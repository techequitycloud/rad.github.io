---
title: "Listmonk sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Listmonk sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Listmonk_CloudRun.md @ ce7fdd13 sha256:5f0200dc2093 -->

# Listmonk sur Cloud Run — Guide de lab {#listmonk-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Listmonk_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 et 2) environ 40 à 50 minutes, la majeure partie étant consacrée à l'attente du premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

Listmonk est un gestionnaire de newsletters et de listes de diffusion auto-hébergé écrit en Go : abonnés, listes, modèles et campagnes, une interface d'administration et une API REST, le tout reposant sur PostgreSQL. Le module **Listmonk on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) sur le port 9000, adossé à Cloud SQL pour PostgreSQL 15 via la socket Cloud SQL. C'est une fine enveloppe : les éléments spécifiques à Listmonk proviennent de la configuration partagée de l'application Listmonk — une image personnalisée construite à partir de la version `listmonk/listmonk` nommée dans `application_version` (par défaut `v6.2.0`) avec le client PostgreSQL ajouté, un script de démarrage qui installe le schéma de manière idempotente et le met à niveau lorsqu'une version plus récente l'exige, qui pointe l'URL racine publique de Listmonk vers le service, et qui réinitialise un utilisateur API programmatique à chaque démarrage, le job `db-init`, un bucket `uploads` et trois secrets (le mot de passe administrateur, le jeton API et, depuis le socle, le mot de passe de la base de données). Tout le reste — la mise en réseau, les secrets, les jobs, les sauvegardes, la sécurité et la surveillance — provient du socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités de campagne de Listmonk. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion à l'interface d'administration de Listmonk. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3–6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Listmonk avec les valeurs par défaut, se connecter à l'interface d'administration et trouver chaque ressource créée | 30–40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Listmonk sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, comprendre pourquoi une instance reste active pour les campagnes programmées et répartir le trafic entre les révisions sans perturber les utilisateurs de l'API | 30–40 min | Oui (plus de CPU et de mémoire ; l'instance toujours active est dans la base de référence) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant l'interface d'administration, et voir l'impact sur les liens des abonnés | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et issues de Secret Manager, voir une variable nommée d'après un secret être déplacée automatiquement dans Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter le module par rapport à la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Listmonk derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé, et voir pourquoi ses liens publics nomment toujours `run.app` | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Voir le bucket `uploads` monté là où Listmonk écrit les médias, et prouver qu'un fichier importé survit à un redémarrage | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver l'identité de la base de données de Listmonk, voir quels paramètres sont inactifs et exécuter une rotation automatique de mot de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation chaîné et un job programmé qui vérifie les réponses de Listmonk | 25 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Listmonk, créer un test de disponibilité sur un chemin public et une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir quelles variables Redis le socle injecte — que Listmonk lui-même ne lit jamais | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Listmonk à partir de la plateforme RAD, vous connecter à l'interface d'administration et localiser chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service déployé, le job, le bucket, le secret ou la politique.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si cela existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris l'ensemble des labs de fonctionnalités — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- **Pour envoyer de vraies campagnes :** un serveur SMTP que vous contrôlez (configuré dans Listmonk sous **Settings → SMTP**). Aucun des labs n'en a besoin.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les saisies selon le nom du lab, puis validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Update-safe vs not.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (Appliquer la sécurité des mises à jour) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade de la *planification* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection en action.
- **One lab at a time.** Appliquez (apply), vérifiez, puis effectuez un **Revert** (Rétablir) avant de commencer le lab suivant, sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; répétez donc vos propres entrées précédentes ainsi que les valeurs par défaut du formulaire. Les jobs et volumes intégrés du module demeurent, sauf si vous donnez à une entrée le même nom. Le montage `uploads` propre au module constitue l'exception : il est conservé lorsque vous transmettez `gcs_volumes` (Lab 11).
- **Verify by regulating the deployed object back.** (Vérifier en relisant l'objet déployé.) Un apply réussi prouve seulement que Terraform est arrivé à terme. Chaque étape de *vérification* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués sans erreur mais n'avaient eu aucun effet ; la relecture est le seul indicateur fiable.
- **Group 0 variables are never shown on the form** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Listmonk (Cloud Run)** dans la liste des **Platform Modules** (Modules de la plateforme), et choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur le **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Configurez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (Déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous fournissez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec des logs en temps réel.

2. La plateforme construit l'image Listmonk dans Cloud Build, crée le mot de passe de la base de données ainsi que les secrets admin-password et API-token, exécute le job `db-init` (qui crée le rôle et la base de données), et démarre le service. À chaque démarrage, le script de démarrage de l'image exécute `./listmonk --install --idempotent --yes` (une opération sans effet si le schéma existe déjà) puis `./listmonk --upgrade --yes` (rien à faire lorsque la base de données est à jour), écrit l'URL du service dans le paramètre Listmonk `app.root_url`, et effectue un upsert de l'utilisateur API `rad-api` avant que Listmonk n'écoute. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la construction de l'image occupent la majeure partie du temps ; ces deux étapes sont ignorées lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, de sorte que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~listmonk" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~listmonk-admin-password" --format="value(name)" --limit=1)
   API_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~listmonk-api-token" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

Le socle de référence (baseline) avec ses valeurs par défaut : 1 vCPU / 512 MiB (le plancher gen2), exactement une instance qui reste active (`min_instance_count = 1`, `max_instance_count = 1`), **CPU toujours alloué** (`cpu_always_allocated = true`, de sorte que les campagnes planifiées démarrent et que les envois se poursuivent sans requête), une sonde de démarrage TCP sur le port 9000 et aucune sonde de vivacité, le socket Cloud SQL monté sur `/cloudsql`, aucun partage NFS ni Redis, et deux buckets : le `gcs-$SERVICE-uploads` du module et le `gcs-$SERVICE-backups` du socle (foundation). **Le bucket `uploads` est monté sur `/listmonk/uploads` par défaut** — Listmonk y écrit les médias, de sorte que les images importées sont stockées dans le bucket et survivent à une nouvelle révision ou à un passage à zéro (Lab 11).

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire utilisé pour nommer les ressources. Partagé par chaque module déployé pour le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) — la limite est fixée par la limite GCP de 30 caractères pour l'ID de compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Listmonk est opérationnel :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"       # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"   # expect 403: /api/* needs auth
   ```

   `/health` est l'endpoint de santé public de Listmonk ; tout ce qui se trouve sous `/api/` nécessite une connexion ou un jeton API (enregistré dans les résultats des tests pour ce module). C'est pourquoi les sondes utilisent TCP sur le port 9000 plutôt que HTTP sur `/api/health`, le chemin désigné par les variables de sonde.

2. Récupérez le mot de passe administrateur et connectez-vous :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL/admin` et connectez-vous en tant que **`admin`** avec ce mot de passe. Le module transmet le `admin_username` du formulaire (par défaut `admin`) en tant que `LISTMONK_ADMIN_USER` et le secret en tant que `LISTMONK_ADMIN_PASSWORD`, que l'installation de Listmonk utilise pour créer le super-administrateur sur une nouvelle base de données.
   Si vous voyez la page de configuration initiale de Listmonk au lieu d'une page de connexion, créez l'administrateur à cet endroit, puis vérifiez le journal des révisions pour l'étape d'installation (Tâche 5). Modifiez le mot de passe dans **Users** (Utilisateurs) après la première connexion ; le secret n'est lu que lors de la première installation de la base de données.

3. Vérifiez ce que le câblage de démarrage a fourni à Listmonk :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'].startswith(('LISTMONK_','DB_','CLOUDRUN_'))})"
   ```

   Attendu : `DB_HOST` est le répertoire de sockets Cloud SQL `/cloudsql/<project>:<region>:<instance>` ; `DB_NAME` et `DB_USER` sont les noms préfixés par le locataire créés par le socle (foundation) (et non `listmonk`) ; `DB_PASSWORD`, `LISTMONK_db__password`, `LISTMONK_ADMIN_PASSWORD` et `LISTMONK_API_TOKEN` sont des références de secret ; `LISTMONK_API_USER = rad-api` ; `LISTMONK_upload__provider = filesystem` avec le chemin d'importation `/listmonk/uploads` ; `CLOUDRUN_SERVICE_URL` est `https://<service>-<project-number>.<region>.run.app`. Le script de démarrage mappe `DB_*` sur les propres paramètres `LISTMONK_db__*` de Listmonk et copie `CLOUDRUN_SERVICE_URL` dans le paramètre `app.root_url`, afin que les liens dans les e-mails et sur les pages d'abonnement publiques utilisent cette URL.

4. Prouvez que l'utilisateur API programmatique fonctionne. Son jeton se trouve dans Secret Manager et est réinjecté dans la base de données à chaque démarrage, de sorte qu'il survit aux démarrages à froid et à une base de données réinitialisée :

   ```bash
   TOKEN=$(gcloud secrets versions access latest --secret="$API_SECRET" --project="$PROJECT")
   curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: token rad-api:$TOKEN" "$SERVICE_URL/api/lists"   # expect 200
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -E "schema install|app.root_url|API user"
   ```

   Le log affiche `Running listmonk schema install (idempotent)...`, `Setting app.root_url to …` et `API user 'rad-api' ensured (token re-asserted from secret)`.

5. Découvrez ce que le socle de référence a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~listmonk OR name~$SERVICE" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Ne faites pas pivoter le secret du jeton API à la légère.** Tout ce qui appelle Listmonk avec ce jeton (un expéditeur de campagne n8n, par exemple) doit recevoir la nouvelle valeur en même temps.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Listmonk avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs destinataires et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · lire le fonctionnement de la protection optionnelle par IAM deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Temps :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la protection nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs autorisés à accéder au projet et ajoutés comme destinataires des alertes. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application avec SON PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours d'exécution peut casser une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (IAM deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd ses accès à l'échelle du projet sur ces ressources. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes pouvant toujours accéder aux ressources protégées de cette application lorsque fence_enabled est activé : quiconque le déploie, ainsi que les administrateurs de secours (break-glass). (par ex. ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "newsletter" } # lowercase keys/values
dedicated_service_account_id = "listmonk-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et à la création du compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: listmonk-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~listmonk-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-uploads" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Listmonk still works under the new identity (its secrets and the database reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: token rad-api:$TOKEN" "$SERVICE_URL/api/lists"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`.
- **Protection (parcours en lecture seule si vous n'avez pas les rôles au niveau de l'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération pendant une période creuse, et non lors de l'envoi d'une campagne. Le fait de vider ce champ ramène Listmonk sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par le apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de Listmonk, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · découvrir quel champ de nommage ce module ignore et lequel ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"listmonk"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et sans espaces. (par ex., 'listmonk') |
| `display_name` | `"Listmonk"` | Oui | Nom lisible par l'homme pour l'application affiché dans l'interface de la plateforme. (par ex., 'Listmonk') |
| `description` | voir `variables.tf` | Oui | Brève description de l'application. (par ex., 'Listmonk newsletter and mailing list manager') |
| `application_version` | `"v6.2.0"` | Oui | Tag de version appliqué à l'image conteneur. Incrémentez-le pour déclencher la construction d'une nouvelle image. (par ex., 'v6.2.0', 'v3.0.0') |
| `admin_username` | `"admin"` | Oui | Nom de connexion du premier administrateur, utilisé uniquement lors de la configuration d'un nouveau site. Au moins 3 caractères. |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` **choisit la version (release) de Listmonk**. C'est le tag de l'image `listmonk/listmonk` à partir de laquelle le build démarre, et le tag de l'image construite. `latest` est la seule exception : il désigne la version avec laquelle ce module a été testé, qui est `v6.2.0` aujourd'hui, et non la plus récente. Un tag qui n'existe pas fait échouer le build, et le site en cours d'exécution reste dans son état précédent. Passer à une version plus récente peut mettre à niveau la base de données, ce qui ne peut pas être annulé sans sauvegarde.
  Le socle l'injecte également en tant que `APP_VERSION`, que Listmonk ne lit pas.
- `display_name` nomme le déploiement dans les tableaux de bord ; `description` est enregistré sur le service Cloud Run.
- `admin_username` nomme le premier super-administrateur et n'est utilisé que lors de la première installation de la base de données. Le modifier ultérieurement ne renomme rien ; renommez le compte dans Listmonk sous **Users**.

Ce lab utilise `latest`. Il construit la même version que `v6.2.0` sous un autre tag d'image, de sorte que vous observez un nouveau build et une nouvelle révision, sans qu'aucune mise à niveau ne soit effectuée.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Listmonk (lab)"                  # free text, safe to change any time
description         = "Listmonk newsletter manager — lab walkthrough"
application_version = "latest"                          # was "v6.2.0" — same release, new image tag
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. Le changement de version exécute Cloud Build (environ 3 à 5 minutes) et crée une nouvelle révision ; les champs de nommage mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/listmonk:latest (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect latest

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Reconnectez-vous : vos listes et vos abonnés sont toujours là — ils résident dans Cloud SQL, pas dans la révision — et le jeton `rad-api` de la Tâche 2 répond toujours 200.

#### Pour aller plus loin {#explore-further-1}

- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.
- Lisez le **condensé (digest)** de l'image à partir de la révision plutôt que de vous fier au tag (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`) : les images taguées `v6.2.0` et `latest` contiennent la même version de Listmonk.

#### Points de vigilance {#watch-out-for-1}

- **Une version plus récente peut mettre à niveau votre base de données.** À chaque démarrage, le script de démarrage exécute `--install --idempotent` puis `--upgrade`, ce qui ne fait rien lorsque la base de données est à jour. Ainsi, un `application_version` plus récent peut mettre à niveau la base de données au démarrage de la nouvelle révision.
  Le passage de 5.1.0 à 6.2.0 a été testé : un abonné, une campagne et un paramètre modifié ont été conservés. Une mise à niveau ne pouvant être annulée sans sauvegarde, effectuez d'abord une sauvegarde (Lab 7), et lisez les journaux (logs) de révision si la nouvelle révision ne devient pas prête.
- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service, une base de données, des buckets et des secrets flambant neufs — incluant un nouveau jeton d'API — et rend les anciens orphelins ou les détruit.
- `application_name` plus `tenant_id` doivent respecter la limite de 63 caractères pour le nommage — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Ristorez `display_name = "Listmonk"` et la description par défaut, et définissez `application_version = "v6.2.0"` (un autre build de la même version).

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Listmonk, comprendre pourquoi une instance reste active pour les campagnes programmées et déployer
> en toute sécurité avec un découpage du trafic — sans perturber les utilisateurs de l'API.

**Vous allez :** augmenter le CPU et la mémoire · vérifier l'instance active en permanence · étiqueter et répartir le trafic entre les révisions ·
comprendre pourquoi Listmonk doit rester sur une seule instance.
**Durée :** 30 à 40 min · **Coût :** oui, pour le CPU et la mémoire supplémentaires ; la configuration de base facture déjà
une instance en continu · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si le service Cloud Run est déployé. Réglez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur Listmonk. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur en millicores. (par ex. « 1000m », « 2000m ») |
| `memory_limit` | `"512Mi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Listmonk consomme ~30 Mo au repos, mais 512 Mo constitue le minimum absolu : l'environnement d'exécution gen2 ne prend pas en charge &lt; 512 Mo, INDÉPENDAMMENT du mode de facturation du CPU (256 Mo sont rejetés lors de l'apply, que cpu_always_allocated soit true ou false — « memory &lt; 512Mi is not supported with gen2 execution environment »). Descendre plus bas nécessiterait l'environnement hérité gen1, ce qui n'en vaut pas la peine pour ~256 Mo. (par ex. « 512Mi », « 1Gi ») |
| `cpu_always_allocated` | `true` | Oui | Lorsque cette valeur est true (par défaut ici), le conteneur conserve son CPU entre les requêtes (facturation basée sur les instances). Listmonk démarre les campagnes programmées et les envoie depuis le conteneur en cours d'exécution, il a donc besoin de CPU en l'absence de requête. Associé à min_instance_count = 1, cela coûte une instance en continu. Réglez sur false, avec min_instance_count = 0, pour payer uniquement lorsque le site est utilisé ; ce travail attend alors la visite suivante. |
| `min_instance_count` | `1` | Oui | Nombre minimal de conteneurs restant en cours d'exécution. Par défaut à 1 : Listmonk démarre les campagnes programmées et les envoie depuis le conteneur en cours d'exécution, donc sans aucun conteneur, ce travail s'arrête lorsque personne n'utilise le site. Un conteneur tourne alors, et est facturé, en continu. Réglez sur 0, avec cpu_always_allocated = false, pour laisser le site en veille lorsqu'il est inactif : beaucoup moins cher, mais ce travail attend la visite suivante. (par ex. 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Défini par défaut à 1 pour Listmonk. Historiquement, cela DEVAIT être 1 car les utilisateurs de l'API étaient mis en cache par instance ; un utilisateur créé sur une instance recevait donc une erreur 403 sur les autres. Toutefois, la réinitialisation automatique de la base de données (jeton déterministe dans users.password à chaque démarrage) fait que toutes les instances lisent la MÊME ligne d'identifiants, de sorte qu'une valeur >1 est désormais sûre. Maintenu à 1 car l'envoi de bulletins d'information à faible volume nécessite un émetteur unique et Listmonk ne dispose d'aucun mécanisme de coordination pour les processeurs de campagnes simultanés ; à augmenter uniquement si la charge de lecture interactive ou de l'API l'exige. (par ex. 1) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Oui | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. Plage valide : 0 à 3600. (par ex. 300) |
| `enable_cloudsql_volume` | `true` | Oui | Intègre un proxy d'authentification Cloud SQL sous forme de sidecar pour des connexions sécurisées par socket Unix à Cloud SQL PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `container_port` | `9000` | Oui | Port TCP sur lequel écoute le conteneur Listmonk. Listmonk utilise par défaut le port 9000. (par ex. 9000) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par Cloud Run. Utilisez « http1 » ou « h2c ». |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. La somme de toutes les entrées doit être égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |

**À quoi servent les valeurs par défaut.** Listmonk envoie une campagne à partir de routines d'arrière-plan (goroutines) qui continuent de fonctionner après le renvoi de la requête *Start campaign* ; le module définit donc par défaut un CPU toujours alloué. Avec un CPU basé sur les requêtes, Cloud Run limiterait l'émetteur entre les requêtes. Une campagne programmée pour une heure ultérieure est prise en charge par un processus au sein d'une instance en cours d'exécution, de sorte que le module maintient également une instance active (`min_instance_count = 1`). Cette instance est facturée en continu.
Pour laisser le site en veille lorsqu'il est inactif, configurez `min_instance_count = 0` et `cpu_always_allocated = false`.
Cette option est beaucoup moins coûteuse, mais avec zéro instance, rien ne tourne. Par conséquent, une campagne programmée attendra la visite suivante. Le délai d'exécution d'une campagne programmée n'a pas été mesuré sur ce module, quel que soit le paramètre choisi. La mise en veille est sans danger pour les identifiants de l'API, car le script de démarrage réinitialise l'utilisateur `rad-api` à partir de Secret Manager à chaque démarrage à froid.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster sends to large lists
memory_limit         = "1Gi"     # gen2 floor is 512Mi; Listmonk idles far below either
cpu_always_allocated = true      # keep: the sender runs after the request returns
min_instance_count   = 1         # the default: scheduled campaigns have an instance to run on
max_instance_count   = 1         # keep at 1 — see Watch out for
timeout_seconds      = 600
service_labels       = { tier = "newsletter" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 1Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre étiquette et votre annotation. Confirmez ensuite qu'une instance reste chaude : attendez 20 minutes sans trafic et mesurez le temps de réponse d'une requête — elle doit répondre en nettement moins d'une seconde, évitant ainsi un démarrage à froid ainsi que les étapes d'installation et de peuplement du script de démarrage.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"
```

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur la précédente, avec une étiquette (tag) stable pour chacune :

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
  chaque étiquette possède sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, entraînent l'échec du plan. Maintenez la phase de répartition courte : deux révisions en service simultanément correspondent à deux processus Listmonk, avec la réserve concernant les utilisateurs de l'API mentionnée ci-dessous.
- **CPU basé sur les requêtes.** Avec `cpu_always_allocated = false`, l'émetteur de campagnes ne dispose pas d'un CPU constant entre les requêtes, ce qui peut bloquer les envois ; ce n'est pas un paramètre à tester sur une liste de diffusion à laquelle vous tenez.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- **Conservez `max_instance_count = 1`.** Listmonk met en cache les utilisateurs de l'API par processus. Mesuré sur la variante GKE (10-09-2026, deux réplicas) : un utilisateur d'API créé via l'interface d'administration ou `POST /api/users` sur une instance s'authentifiait avec succès (**200**) sur celle-ci, mais renvoyait une erreur **403** sur l'autre, tandis que les données ordinaires telles que les listes étaient visibles depuis les deux. Le jeton `rad-api` initialisé au démarrage fonctionnait sur les deux instances, car chacune réaffirme sa valeur au lancement. Par conséquent, une seconde instance — y compris une révision canary — provoque des échecs intermittents pour les identifiants d'API créés par l'utilisateur. La description de cette variable indique pourtant qu'plus d'une instance est désormais sûre ; les mesures montrent le contraire pour tout utilisateur d'API que vous créez vous-même.
- `memory_limit` doit rester supérieur ou égal à 512Mo : Cloud Run en gen2 refuse toute valeur inférieure.
- `container_port` doit rester à 9000 — la configuration de Listmonk définit
  `LISTMONK_app__address = "0.0.0.0:9000"`.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité (uptime check) du lab 14 ; le régler sur 0 supprime ce test.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

La réversion crée une révision supplémentaire et rétablit les valeurs par défaut. Une instance reste active et continue d'être facturée en continu.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler les réseaux pouvant atteindre l'URL `run.app` de Listmonk et exiger une connexion Google avant qu'un utilisateur ne voie la page de connexion administrateur de Listmonk.

**Vous allez :** restreindre l'ingress et observer les 404 distinctes · choisir un mode d'egress · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic peuvent atteindre le service Cloud Run. Utilisez 'all', 'internal' ou 'internal-and-cloud-load-balancing'. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé via le réseau VPC. Utilisez 'ALL_TRAFFIC' ou 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **Non** | Active l'Identity-Aware Proxy pour exiger une authentification par identité Google. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder via IAP. Utilisez le format 'user:email@example.com'. |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. Utilisez le format 'group:name@example.com'. |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise sur place, environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/health` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Listmonk.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker (appelant) et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant toute modification. C'est voulu : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Listmonk injoignable par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Listmonk — SMTP vers votre fournisseur de messagerie, webhooks — via Cloud NAT. Vérifiez que le service répond toujours par 200. L'adresse sortante du NAT est gérée par Google et peut changer, donc un relais SMTP qui restreint les IPs sources par liste blanche a besoin d'une adresse NAT fixe provenant de `Services_GCP`.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; page `Error 404 (Not Found)!!1` de Google = permission invoker manquante ; page 404 propre à Listmonk = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le lab 10 `enable_cdn`.
- IAP ajoute une authentification en amont de Listmonk ; Listmonk requiert toujours sa propre connexion par la suite.
- **IAP couvre tous les chemins, y compris les chemins publics.** Les abonnés qui cliquent sur un lien d'inscription, de désabonnement ou d'archivage dans un e-mail, ou qui ouvrent le formulaire d'abonnement public, ne figurent pas parmi vos utilisateurs autorisés et obtiennent une erreur **403**. IAP convient à un usage strictement interne de Listmonk ; pour une instance qui envoie des e-mails au public, protégez plutôt l'administration avec la propre authentification de Listmonk. Le jeton `rad-api` cesse également de fonctionner via IAP pour les appelants sans identité Google.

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

> **Objectif :** transmettre la configuration et les identifiants au conteneur de manière sécurisée, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair dont le nom évoque un secret · ajouter une annotation personnalisée et des labels au service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run. À utiliser pour la configuration non sensible de Listmonk. Pour les valeurs sensibles, utilisez plutôt secret_environment_variables. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée non vide de `environment_variables` dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet à la réplication Secret Manager de se terminer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Définissez à null pour désactiver. (ex. : '2592000s' pour 30 jours) |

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'erreur — les secrets référencés doivent exister avant le déploiement.
- Remplacez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont volontairement laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Listmonk lit sa propre configuration à partir de variables `LISTMONK_*` comportant un double souligné entre les sections (`LISTMONK_app__address`) ; une variable en clair que vous ajoutez avec cette forme remplace la valeur du module portant le même nom.
- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (lab 12), aucune rotation n'est effectuée.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de base de données, en lancer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage Cloud Storage) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. Laisser vide pour désactiver (ex. '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde (ex. 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Source de l'import de sauvegarde. Utilisez 'gcs' ou 'gdrive'. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde (ex. 'sql', 'gz', 'tar'). |

**`backup_uri` n'est pas utilisé.** L'import lit le fichier nommé dans `backup_file` sur le formulaire (par défaut `backup.sql`) depuis `gs://gcs-$SERVICE-backups/` ; rien ne prépare ce fichier pour Listmonk, vous devez donc d'abord importer votre dump sous ce nom (voir *Pour aller plus loin*). La sauvegarde couvre uniquement la base de données — abonnés, listes, campagnes, modèles et paramètres. Les médias importés sont des fichiers, pas des lignes (Lab 11).

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'export.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- Après une restauration, redémarrez Listmonk (tout **Update** qui crée une révision) : le script de démarrage réapplique `app.root_url` et l'utilisateur `rad-api` aux lignes restaurées, et Listmonk recharge son cache en mémoire des utilisateurs de l'API.
- Activer `enable_backup_import` sans avoir préalablement importé `backup.sql` génère un job d'import sans fichier à lire.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses actions et ses limites, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses éléments associés · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40 min ou plus (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build qui lance automatiquement un build lors d'un push sur GitHub. Nécessite github_repository_url et le token. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub pour la CI/CD (ex. 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Personal Access Token GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build, en alternative à un PAT. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Cloud Deploy géré avec des étapes de promotion. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestation. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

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

*Vérifié sur `App_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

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

- **Règles de garde.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestation ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service, sa base de données et ses jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le token GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données Listmonk dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont s'exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20–30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts. Ce lab utilise le bucket `gcs-$SERVICE-uploads` du module, qui existe toujours, sous un préfixe `sqlscripts/` que Listmonk ne lit jamais.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur racine de la base de données. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM GCE NFS intégrée (inline) lorsqu'aucun serveur existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** se trouvent dans ce groupe mais n'ont rien à voir avec SQL : ils nomment le serveur NFS que le socle doit utiliser ou créer, et n'importent que pour `enable_nfs = true` (Lab 11). Listmonk est livré avec NFS désactivé, vous pouvez donc laisser ces deux paramètres tranquilles.

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, afin qu'un mauvais ordre échoue clairement :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-uploads/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-uploads"  # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2–3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide ne ferait rien en silence).

#### Points de vigilance {#watch-out-for-7}

- N'écrivez pas dans les propres tables de Listmonk depuis un script : le schéma appartient au programme d'installation de Listmonk, et une mise à niveau ultérieure s'attend à ce qu'il reste intact. Gardez les tables de lab séparées, comme ici.
- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et effacez le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-uploads/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Listmonk derrière un équilibreur de charge HTTPS mondial avec un pare-feu d'application web, un CDN optionnel et un nom d'hôte doté d'un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · joindre Listmonk sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN · voir où pointent encore les propres liens de Listmonk.
**Temps :** 30–45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert mondiale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Le DNS doit pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor placé devant un équilibreur de charge HTTPS mondial. Lorsqu'il est activé, configurez application_domains. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (politique de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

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

# Listmonk through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health"                            # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"                                 # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un bannissement basé sur le débit, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `lists.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["lists.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le HTTP sur le port 80 redirige vers le HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/health" | grep -i location`.
- Vérifiez les en-têtes du CDN sur une ressource statique : choisissez-en une que l'interface d'administration charge (l'onglet Réseau du navigateur les affiche) et répétez `curl -sI "https://$LB_HOST/<asset-path>" | grep -i -E "age|cache"`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- **Les propres liens de Listmonk nomment toujours l'URL `run.app`.** Son URL racine publique est un paramètre de base de données (`app.root_url`), et le script de démarrage l'écrase avec `CLOUDRUN_SERVICE_URL` — toujours l'adresse `run.app` — à **chaque** démarrage. Avec Cloud Armor activé, cette adresse est fermée, de sorte que les liens d'inscription, de désabonnement et d'archivage dans les e-mails, ainsi que les liens de l'administrateur lui-même, pointent vers une URL qui renvoie 404 ; modifier l'URL racine sous **Settings** ne dure que jusqu'au redémarrage suivant. Relisez-la avec `gcloud run services logs read "$SERVICE" … | grep app.root_url`. N'envoyez pas de campagnes via un Listmonk protégé par Cloud Armor tant que cela n'a pas été corrigé dans le module.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la politique, le certificat et l'IP, et remet le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** voir le bucket `uploads` monté à l'emplacement où Listmonk écrit les médias, et prouver qu'un fichier importé survit à un redémarrage.

**Vous allez :** ajuster le bucket `uploads` du module · lire son point de montage par défaut au chemin d'import de Listmonk · effectuer une séquence écriture-redémarrage-lecture sur une image importée.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés KMS et des clés ; elles n'ont pas été testées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner. Utilisé uniquement lorsque create_cloud_storage est défini sur true. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes de système de fichiers à l'aide de GCS Fuse. Le bucket des uploads est également toujours monté sur /listmonk/uploads, afin que les médias importés persistent après un redémarrage ou un passage à zéro des réplicas ; vos propres entrées y sont ajoutées. Une entrée disposant du même chemin de montage s'y substitue. Nécessite l'environnement d'exécution gen2. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée une clé KMS CMEK pour le chiffrement du stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur Artifact Registry. |

**Où Listmonk écrit.** La configuration de Listmonk définit `LISTMONK_upload__provider =
filesystem` et `LISTMONK_upload__filesystem__upload_path = /listmonk/uploads`, et crée un bucket `gcs-$SERVICE-uploads`. Le module monte toujours ce bucket sur `/listmonk/uploads`, de sorte que chaque image que vous importez sous **Media** est écrite dans le bucket et s'y trouve toujours après la révision suivante ou le passage à zéro. Vos propres entrées `gcs_volumes` sont ajoutées à ce montage. Il est omis uniquement si votre propre entrée ou le NFS est monté sur `/listmonk/uploads` ; les imports sont alors conservés à cet endroit (vérifié dans un plan, et non sur un site en cours d'exécution). Le NFS (`enable_nfs`, `nfs_mount_path`) n'est pas utilisé par Listmonk ; son activation monte un partage vide.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "uploads", versioning_enabled = true },     # overrides the module's uploads bucket
]
gcs_volumes = []   # leave empty: the module mounts gcs-<service>-uploads at /listmonk/uploads by default
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Active le versionnement pour `gcs-$SERVICE-uploads`. Le montage GCS Fuse est déjà présent et ne change pas. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

Le montage par défaut et le test écriture-redémarrage-lecture ont été testés sur un véritable site Listmonk Cloud Run le 25 décembre 2026. Le paramètre de versionnement a été *vérifié sur `Odoo_CloudRun`*, qui fait appel au même code Foundation ; il n'a pas été réexécuté sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-uploads at /listmonk/uploads, and /cloudsql
```

**Écriture-redémarrage-lecture sur un import.** Dans l'interface d'administration, ouvrez **Campaigns → Media**, importez une petite image, puis vérifiez que l'objet a atteint le bucket et forcez une nouvelle révision :

```bash
gcloud storage ls "gs://gcs-$SERVICE-uploads/"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Rechargez **Media** et ouvrez l'image : elle doit toujours s'afficher. (Le **Update** suivant supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.) Testé sur un site réel le 25 décembre 2026 : le fichier était toujours présent, identique, après un redémarrage et après un second apply.

#### Pour aller plus loin {#explore-further-9}

- Avec le code précédent, qui ne montait pas le bucket, la même séquence faisait perdre le fichier : l'import apparaissait dans la bibliothèque mais son fichier avait disparu après le redémarrage.
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-uploads" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression de `uploads` de `storage_buckets` supprime uniquement votre surcharge ; le module crée toujours le bucket. L'ajout de vos propres entrées `gcs_volumes` conserve le montage par défaut. L'une de vos entrées montée sur `/listmonk/uploads` s'y substitue, et les imports vont alors dans votre bucket (vérifié dans un plan, et non sur un site en cours d'exécution).
- **Sites existants :** les fichiers importés avant cette modification se trouvent à l'intérieur du conteneur et non dans le bucket. La mise à jour remplace le conteneur et ils sont perdus. Rien ne les copie. Téléchargez-les depuis la page Media avant d'effectuer la mise à jour, puis importez-les à nouveau ensuite.
- La suppression du déploiement supprime le bucket ainsi que tous les fichiers importés (`force_destroy`).
- Les imports de médias consistent en des fichiers entiers écrits en une seule fois, ce que GCS Fuse gère bien ; ne pointez pas d'autres chemins Listmonk vers le bucket.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Le versionnement est désactivé. Le montage demeure : il s'agit du paramètre par défaut, et les imports continuent d'aller dans le bucket.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de Listmonk, voir quels paramètres la nomment réellement et faire pivoter son mot de passe automatiquement sans perturber Listmonk.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à partir de la révision · confirmer les variables qui sont inertes · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service répartiteur) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `db_name` | `"listmonk"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL PostgreSQL (par exemple, 'listmonk'). N'apparaît pas dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci ainsi que son utilisateur portent le nom du déploiement. |
| `db_user` | `"listmonk"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Listmonk (par exemple, 'listmonk'). N'apparaît pas dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci ainsi que son utilisateur portent le nom du déploiement. |
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Listmonk requiert PostgreSQL. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16–64 (par exemple, 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `db_password_env_var_name` | `"LISTMONK_db__password"` | Oui | Nom de la variable d'environnement sous laquelle le mot de passe de la base de données est injecté dans le conteneur. Listmonk lit directement LISTMONK_db__password, cette valeur est donc préconfigurée. Ne la surchargez que si vous devez la modifier. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après la rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run (par exemple, 90). |

**`db_name` et `db_user` ne nomment rien.** Le socle (foundation) crée toujours la base de données et l'utilisateur avec des noms dérivés du nom du service (`$SERVICE`, les tirets devenant des underscores) et les injecte sous les noms `DB_NAME` et `DB_USER` ; le script de démarrage de Listmonk les copie dans `LISTMONK_db__database` et `LISTMONK_db__user`. Conservez les valeurs par défaut pour les deux.
`db_password_env_var_name` (valeur par défaut `LISTMONK_db__password`) injecte le mot de passe de la base de données une seconde fois, sous le nom lu par Listmonk ; le script de démarrage y associerait de toute façon `DB_PASSWORD`. Ce module ne comporte aucune autre variable d'alias `DB_*`. `database_type` doit rester sur PostgreSQL : le script de démarrage et le job `db-init` utilisent tous deux `psql`.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, un service répartiteur, un déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD|LISTMONK_db__password"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` et `DB_USER` soient égaux au nom du service avec des underscores, et à ce que `DB_PASSWORD` et `LISTMONK_db__password` soient des références au même secret.

Faites à présent pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne indiquant que la rotation est terminée, à une nouvelle version `ENABLED` et à la précédente `DISABLED` (conservée pour le retour arrière). Les instances lisent le mot de passe au démarrage, forcez donc une nouvelle instance (effectuez un **Update** avec une modification inoffensive telle que `environment_variables = { ROTATION_CHECK = "1" }`), puis prouvez que Listmonk accède à sa base de données avec le nouveau mot de passe :

```bash
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: token rad-api:$TOKEN" "$SERVICE_URL/api/lists"   # expect 200
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 \
  | grep -i -E "password authentication|API user|schema install"
```

La rotation s'exécute également selon son propre calendrier : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager alors que la base de données détient toujours l'ancien. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- La rotation modifie uniquement le mot de passe de la **base de données**. Le mot de passe administrateur et le jeton `rad-api` constituent des secrets distincts qui ne font pas l'objet d'une rotation.
- Conservez `enable_cloudsql_volume = true` (Lab 4) : le script de démarrage se connecte via le socket avec `ssl_mode = disable`, ce qui n'est correct que pour le socket.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrents autour de Listmonk sans perdre le
> job essentiel `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié qui
vérifie les réponses de Listmonk · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs exécutés une seule fois lors du déploiement pour initialiser l'application. Le job db-init par défaut crée la base de données PostgreSQL et l'utilisateur ; Listmonk gère l'installation du schéma au démarrage. |
| `cron_jobs` | `[]` | Yes | Tâches récurrentes planifiées déployées en tant que Cloud Run jobs déclenchés par Cloud Scheduler. |

Le seul job par défaut du module est `db-init` ; vos propres jobs s'exécutent à côté de lui.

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
  name = "listmonk-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/health && echo listmonk-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-listmonk-ping` et son déclencheur scheduler, et exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-listmonk-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-listmonk-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-listmonk-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # listmonk-ok
```

Résultat attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
scheduler est `ENABLED` avec votre cron, et l'exécution manuelle consigne `listmonk-ok`.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du scheduler devient `PAUSED`.
- Si vous définissez `min_instance_count = 0`, une requête provenant d'un job cron réveille l'instance, qui reste ensuite
  active pendant la fenêtre d'inactivité de Cloud Run. Cela permet de maintenir le planificateur interne de Listmonk actif un certain temps,
  mais il s'agit d'un effet secondaire, pas d'une garantie de planification. Conservez la valeur par défaut `min_instance_count = 1` (Lab 4)
  si les campagnes planifiées sont importantes.

#### Points de vigilance {#watch-out-for-11}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- `script_path` est relatif au répertoire du module, tel qu'indiqué.
- Les jobs d'initialisation contournent le point d'entrée du conteneur Listmonk ; ce sont des conteneurs simples dotés de votre commande.
  L'installation du schéma et la création de l'utilisateur API se produisent dans le script de démarrage du service, et non dans un job.
- Les Cloud Run Jobs nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le `db-init` par défaut du module revient ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre comment les sondes de Listmonk sont configurées, obtenir un test de disponibilité qui vous alerte,
> et ajouter votre propre alerte sur métrique.

**Vous allez :** lire les sondes en direct · voir quelles variables de sonde sont dynamiques · créer un test de disponibilité
sur un chemin qui répond 200 sans authentification · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; il nécessite l'instance toujours active, qui est
la configuration par défaut) · **Prérequis :** `min_instance_count >= 1` (valeur par défaut) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration de la sonde de démarrage. Listmonk expose /api/health. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration de la sonde de vivacité. Utilise /api/health pour vérifier que Listmonk est en cours d'exécution. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration d'un test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Yes | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont dynamiques.** `startup_probe` et `liveness_probe` atteignent le service via
la configuration de Listmonk. Les valeurs par défaut sont délibérées : la sonde de démarrage est en **TCP** sur le port
9000 (délai initial de 30 s, jusqu'à 30 échecs espacés de 10 s), et la sonde de vivacité est **désactivée**.
Toutes deux nomment `/api/health`, qui nécessite une authentification et répond 403 à une sonde — ne basculez donc pas
l'une ou l'autre vers HTTP sur ce chemin. L'infrastructure de santé publique est `/health`. Il en va de même pour
`uptime_check_config`, dont le chemin par défaut est également `/api/health` : un test de disponibilité laissé sur ce chemin
échouerait indéfiniment. `startup_probe_config` et `health_check_config` (Annexe) sont déclarées mais
jamais transmises, elles ne modifient donc rien.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # the default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "listmonk-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Résultat attendu : un `startupProbe` avec `tcpSocket` et un `livenessProbe` avec `httpGet` sur `/health`
toutes les 30 s ; un test de disponibilité `$SERVICE-uptime-check` sur `/health` ciblant l'hôte du service (ou le
nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-listmonk-request-volume`. Dans la
Console, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques
minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est intentionnel — un
  test ciblant un service passant à zéro indique qu'il est arrêté pendant son sommeil ou le maintient actif
  et le facture silencieusement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — ce qui confirme quels champs
  sont dynamiques.

#### Points de vigilance {#watch-out-for-12}

- Un test de disponibilité ou une sonde HTTP sur `/api/health` échoue : ce chemin répond 403 sans authentification.
- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
liveness_probe = {
  enabled = false, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le socle injecte concernant Redis et l'impact de la définition d'un mot de passe — sachant que Listmonk lui-même ne lit rien de tout cela.

**Vous allez :** lire les variables Redis injectées · changer le port · définir `redis_auth` et observer ce qui est ajouté et supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis. Listmonk ne requiert pas Redis ; cette variable est fournie pour assurer la compatibilité avec la plateforme. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Laissez vide si Redis ne nécessite pas d'authentification. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Requis lorsque enable_redis est à true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par ex. '6379'). |

**Listmonk n'utilise pas Redis.** Sa configuration ne lit aucune variable `REDIS_*`, ce lab illustre donc uniquement le comportement du socle ; l'activation de Redis ne change rien au fonctionnement de Listmonk. Listmonk se déploie également avec `enable_nfs = false`, et le socle recherche la machine virtuelle NFS partagée qui héberge Redis uniquement lorsque NFS est activé — par conséquent, sans `redis_host`, définissez également `enable_nfs = true`, sinon `REDIS_HOST` restera vide.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
enable_nfs   = true                       # lets the foundation find the NFS VM that hosts Redis
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la machine virtuelle NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| set | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire elle-même l'URL à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Des valeurs erronées entraînent l'échec de la connexion de l'application malgré un déploiement réussi.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
enable_nfs   = false
redis_port   = "6379"
redis_auth   = ""
```

`REDIS_URL` est rétabli et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20–30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin des droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès au réseau VPC-SC. Découverte automatique si vide. |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est activée, les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Découverte automatique si vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans Logs Explorer — elle n'existe que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer les administrateurs hors de la console.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle (scaler)** en modifiant les entrées de nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle relève donc d'une modification de configuration et non d'une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~listmonk" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données ne sont plus synchronisés (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également réexécutés à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée est généralement accessible uniquement via IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE` avec des tirets basculés en underscores, mot de passe issu de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user=<db-user>` fonctionne également.

8. **Surveiller les quotas régionaux.** Un service permanent (always-on) monopolise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'Explorateur de journaux :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est vert sous Surveillance → Tests de disponibilité, et consultez Alertes → Règles.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques robustes pour les modes de défaillance les plus probables. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — la page 404 de l'application, la page 404 de Google (`run.invoker` manquant ou chemin géré par le front-end tel que `/healthz`), ou la page 404 de l'entrée (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` suivante est la nouvelle tentative non-SSL de psql, pas un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Échec du test de disponibilité sur un service sain :** il sonde un chemin qui ne répond pas 200 sans authentification, ou `/healthz` via le front-end ; utilisez un chemin public (Lab 14). Aucun test de disponibilité du tout : `min_instance_count` vaut 0, le service passe donc à zéro.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant que quoi que ce soit ne soit modifié (Labs 5, 2, 10).
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour le journal du build ayant échoué sous Cloud Build → Historique.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière (fence) active, une identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux lors du démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services continus ; réduisez les autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* du Guide de configuration pour connaître les spécificités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue de **suppression**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies de bucket suivent le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes propres à Listmonk pour les tâches 3 à 6 {#listmonk-specific-notes-for-tasks-36}

- **Mise à niveau de Listmonk.** Définissez `application_version` sur une version plus récente (Lab 3). Le script de démarrage met à niveau la base de données lorsque la nouvelle révision démarre. Une mise à niveau ne peut pas être annulée sans sauvegarde, effectuez-en donc une au préalable (Lab 7) et surveillez le journal de la nouvelle révision.
- **Instance unique.** Conservez `max_instance_count = 1` (Lab 4) ; les utilisateurs de l'API que vous créez vous-même sont mis en cache par processus.
- **Jeton d'API pour les intégrations.** L'utilisateur `rad-api` et son jeton basé sur un secret sont régénérés à chaque démarrage ; pointez les intégrations vers le secret du jeton (`$API_SECRET`) plutôt que vers un jeton copié depuis l'interface utilisateur.
- **La révision ne devient jamais prête.** Lisez le journal de révision : le script de démarrage affiche chaque étape (`schema install`, `app.root_url`, `API user`) avant `Starting listmonk...`. Un
  `password authentication failed` à cet endroit indique un problème d'identifiants de base de données (Lab 12) ; un `Starting listmonk...` manquant après la ligne d'installation signifie que Listmonk a refusé de démarrer sur le schéma existant.
- **Les liens dans les e-mails pointent vers le mauvais hôte.** Le script de démarrage réécrit `app.root_url` vers l'URL `run.app` à chaque démarrage (Lab 10).
- **Médias manquants après un redémarrage.** Le bucket `uploads` est monté par défaut ; lisez le point de montage pour voir ce qui se trouve à l'emplacement `/listmonk/uploads` (Lab 11). Les fichiers importés avant la mise à jour qui a ajouté le montage par défaut se trouvaient à l'intérieur du conteneur et sont perdus.
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données Listmonk — chaque abonné, liste et campagne — ainsi que le bucket `uploads`. Effectuez d'abord un export (Lab 7) et copiez les médias :
  `gcloud storage cp -r "gs://gcs-$SERVICE-uploads" ./listmonk-uploads`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée devrait demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé — n'a aucun effet dans ce module. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Définissez sur 0 pour désactiver le nettoyage. Non référencé — n'a aucun effet dans ce module. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP / loopback que la communication de service à service de Cloud Run ne peut pas transporter, par ex. un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par ex. pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal en tant que `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données porte toujours le nom de `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur porte toujours le nom de `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom lisible par l'homme pour l'interface utilisateur de la plateforme et les tableaux de bord. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | `custom` compile l'application d'exemple avec Cloud Build ; `prebuilt` déploie `container_image` tel quel. |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur / mémoire (`cpu_request`, `mem_request` facultatifs). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Oui | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'une exécution de job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se figer jusqu'au délai d'attente global du build. Définissez-le au moins sur les multiplicateurs de délai d'attente de la tâche du job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager où le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération de UUID), 'pg_trgm' (recherche de texte par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (en mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu de la découverte. |
| `startup_probe_config` | voir `variables.tf` | Oui | Barrière avant qu'une instance ne reçoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Listmonk avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Application Identity | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et suivre la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime & Scaling | Dimensionner le CPU et la mémoire, comprendre pourquoi une instance reste active pour les campagnes planifiées, et répartir le trafic entre les révisions sans perturber les utilisateurs de l'API |
| Lab 5 — Ingress, VPC & IAP | Contrôler qui peut accéder à l'URL `run.app` et ajouter une connexion Google devant l'interface d'administration, et observer l'impact sur les liens des abonnés |
| Lab 6 — Environment Variables & Secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée selon un secret vers Secret Manager, et attribuer des libellés et des annotations au service |
| Lab 7 — Backup & Maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande, et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD & GitHub Integration | Activer Binary Authorization et relire la politique associée ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Custom Initialisation & SQL | Stocker des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placer Listmonk derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé, et comprendre pourquoi ses liens publics mentionnent toujours `run.app` |
| Lab 11 — Cloud Storage & NFS | Voir le bucket `uploads` monté à l'emplacement où Listmonk écrit ses médias, et prouver qu'un fichier uploadé survit à un redémarrage |
| Lab 12 — Database Backend | Identifier l'identité de la base de données de Listmonk, repérer les paramètres inactifs et exécuter de bout en bout une rotation automatique de mot de passe |
| Lab 13 — Jobs & Scheduled Tasks | Ajouter votre propre job d'initialisation chaîné et un job planifié qui vérifie les réponses Listmonk |
| Lab 14 — Observability & Health | Lire les sondes de Listmonk, créer un test de disponibilité sur un chemin public et configurer une politique d'alerte personnalisée |
| Lab 21 — Redis Cache | Voir quelles variables Redis le socle injecte — que Listmonk ne lit jamais lui-même |
| Lab 22 — VPC Service Controls & Audit Logging | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé |
