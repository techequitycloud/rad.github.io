---
title: "Infisical sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Infisical sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Infisical_CloudRun.md @ ce7fdd13 sha256:6954d2113cf6 -->

# Infisical sur Cloud Run — Guide de lab {#infisical-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Infisical_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 35 à 50 minutes, la majeure partie étant consacrée à l'attente du premier déploiement et du build de l'image ; chaque lab de fonctionnalité prend 15 à 45 minutes ; l'ensemble des labs de bout en bout prend environ 7 heures.

Infisical est une plateforme open-source de gestion des secrets : les équipes stockent les secrets d'application et de CI dans des projets et des environnements, et les machines les récupèrent via la CLI, les SDKs ou l'API. Chaque valeur de secret est chiffrée dans la base de données avec une clé racine côté serveur. Le module **Infisical sur Cloud Run** déploie le serveur Infisical en tant que service Cloud Run v2 (gen2) sur le port 8080, adossé à Cloud SQL pour PostgreSQL 15 via la socket Cloud SQL, avec Redis sur le serveur NFS partagé. Il s'agit d'un wrapper léger : les éléments spécifiques à Infisical proviennent de la configuration d'application Infisical partagée — une image personnalisée construite `FROM infisical/infisical` (`latest` résout vers le `v0.162.10` épinglé) dont le script de démarrage assemble l'unique `DB_CONNECTION_URI` d'Infisical à partir des variables de base de données de la plateforme, un job `db-init`, une étape de démarrage qui crée le premier administrateur avec la CLI Infisical (un job `admin-bootstrap` peut le répéter), et trois secrets générés : la **clé de chiffrement** (`ENCRYPTION_KEY`), le secret de signature de session (`AUTH_SECRET`) et le mot de passe de l'administrateur de bootstrap. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun. Infisical ne conserve aucun fichier : tout son état se trouve dans PostgreSQL, et c'est la clé de chiffrement qui rend cet état lisible.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de gestion des secrets d'Infisical. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut, la vérifier, vérifier le premier administrateur et se connecter. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (lab 4 = groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploiter, observer, dépanner et supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Infisical avec les valeurs par défaut, vérifier le premier administrateur et trouver chaque ressource créée | 35–50 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Infisical sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Barrière (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid (cold starts), épingler la version d'Infisical construite et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, et comprendre pourquoi la connexion Google devant une API de secrets pertinence ses clients machine | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et issues de Secret Manager, trouver où réside la clé de chiffrement, et observer le déplacement d'une variable nommée avec un identifiant vers Secret Manager | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et comprendre pourquoi une restauration nécessite également la clé de chiffrement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Déposer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Placer un équilibreur de charge HTTPS global, Cloud Armor WAF et CDN devant le service, et observer le blocage d'une sonde XSS | 30–40 min | **Oui** (équilibreur de charge, politique) | Aucune (domaine personnalisé optionnel : nécessite un DNS) |
| [Lab 11](#lab-11--storage-filesystem--image-registry-group-11) | 11 | Créer un bucket GCS versionné, le monter avec GCS Fuse et prouver que les écritures via le point de montage atterrissent dans le bucket | 20–30 min | Faible (stockage de bucket) | Aucune (les modifications AR CMEK modifient l'état KMS du projet) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de l'application, y ajouter des alias de variables d'environnement et exécuter une rotation automatique de mot de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job après les jobs intégrés `db-init` et `admin-bootstrap`, et planifier un job qui vérifie l'état d'Infisical | 25 min | Réduit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire la sonde de démarrage TCP d'Infisical et la sonde de vivacité (liveness) désactivée, créer un test de disponibilité (uptime check) et une politique d'alerte personnalisée | 20 min | Réduit | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir quelles variables Redis atteignent Infisical, et pourquoi `redis_auth` nécessite `redis_host` sur ce module | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[External setup required]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Infisical depuis la plateforme RAD, vérifier son premier administrateur, vous connecter et localiser chaque ressource qu'il provisionne.
- Indiquer où réside la clé de chiffrement d'Infisical, pourquoi elle survit à chaque redéploiement et ce qui la ferait changer.
- Modifier les paramètres d'exécution, de réseau, de secrets, de sauvegarde, de CI/CD, de stockage, de base de données, de job, d'observabilité, de Redis et de sécurité via la plateforme, et vérifier chaque modification en relisant la ressource déployée.
- Exploiter, surveiller, dépanner et supprimer en toute sécurité le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, le serveur NFS qui héberge également Redis, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Toute autre saisie — y compris tout ce qui concerne les labs de fonctionnalité — est modifiée par la suite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET`, `ENC_SECRET` et `ADMIN_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments** (déploiements), ouvrez votre déploiement, cliquez sur **Update** (mettre à jour), cochez **Enable advanced mode** (activer le mode avancé) pour afficher tous les groupes, modifiez les champs correspondant au nom du lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Update-safe vs not.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'*Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (imposer la sécurité des mises à jour) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **One lab at a time.** Appliquez, vérifiez, puis effectuez un **Revert** avant de commencer le lab suivant, sauf si un lab indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres saisies précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Verify by reading the deployed object back.** Un apply réussi (vert) prouve seulement que Terraform est arrivé au bout. Chaque étape de *Verify* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'endpoint. Les tests par groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués proprement sans produire aucun effet ; la relecture est le seul signal fiable.
- **Group 0 variables are never shown on the form** — ils sont définis par la plateforme ou par un module conteneur. Consultez l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Infisical (Cloud Run)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`. Définissez `admin_email` (Groupe 3) sur une adresse qui vous appartient (`<your-admin-email>`) — elle devient l'identifiant du premier administrateur. Conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme génère la clé de chiffrement, le secret d'authentification et le mot de passe de l'administrateur
   dans Secret Manager, compile l'image Infisical avec Cloud Build, crée la base de données et
   son secret de mot de passe, exécute le job `db-init` (il crée le rôle et la base de données et
   accorde le schéma) et démarre le service. Infisical exécute ses propres migrations de schéma
   au démarrage du serveur. Le serveur crée également lui-même le premier administrateur lors
   de son démarrage. Le job `admin-bootstrap` fait la même chose de l'extérieur ; il est **créé mais non exécuté**,
   car sur Cloud Run, les jobs d'initialisation se terminent avant l'existence du service. Les premiers
   déploiements prennent environ **25 à 40 minutes** (Cloud SQL et la compilation de l'image monopolisent
   l'essentiel du temps ; ces deux étapes sont ignorées lorsque `Services_GCP` fournit déjà la base de
   données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~infisical" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ENC_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~infisical-encryption-key" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~infisical-admin-password" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   echo "Encryption key secret: $ENC_SECRET"; echo "Admin password secret: $ADMIN_SECRET"
   ```

   Les trois secrets Infisical sont nommés `secret-<tenant prefix>-infisical-…` (préfixe du tenant plus
   nom de l'application), et non d'après `$SERVICE`, ce qui explique qu'ils soient retrouvés par suffixe.

La ligne de base avec les valeurs par défaut : 1 vCPU / 2 Go, **mise à l'échelle à zéro** et jusqu'à trois réplicas
(`min_instance_count = 0`, `max_instance_count = 3`, `cpu_always_allocated = false`), la base de données accessible via la
socket Cloud SQL (`enable_cloudsql_volume = true`), Redis sur le serveur NFS partagé
(`enable_redis = true`, `redis_host = ""`), le trafic entrant ouvert à `all`, une sonde de démarrage TCP sur
le port 8080 et aucune sonde de vivacité, `SITE_URL` défini sur la propre adresse `run.app`
du service, un bucket `gcs-$SERVICE-data` provenant de `storage_buckets` (Infisical n'y écrit pas),
et le bucket de sauvegardes du socle `gcs-$SERVICE-backups`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple, prod, dev, t1) — la limite est fixée par la contrainte de GCP limitant à 30 caractères l'ID de compte de service. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée en guise de solution de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le serveur est actif :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"
   curl -s "$SERVICE_URL/api/status"; echo
   ```

   `/api/status` est l'endpoint d'état non authentifié d'Infisical ; attendez-vous à `200` et à un
   court corps JSON. La première requête après une période d'inactivité subit un démarrage à froid (le service passe à l'échelle à partir de zéro).
   La sonde de démarrage n'appelle pas ce chemin — il s'agit d'un contrôle TCP sur le port 8080 (le Lab 14 explique pourquoi).

2. **Vérifiez que l'administrateur existe.** Le serveur crée lui-même le premier administrateur lors
   de son démarrage, avec `admin_email`, le mot de passe généré et l'organisation `admin_organization`
   (par défaut `Default Organization`) :

   ```bash
   curl -s "$SERVICE_URL/api/v1/admin/config" | grep -o '"initialized":[a-z]*'     # "initialized":true
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"admin-bootstrap\"" \
     --project="$PROJECT" --limit=5 --format="value(textPayload)"     # [admin-bootstrap] instance is initialized
   ```

   S'il indique toujours `false` quelques minutes après le premier démarrage, exécutez le job qui réalise la même
   opération de l'extérieur. Il peut être exécuté plusieurs fois sans risque (`--ignore-if-bootstrapped`) :

   ```bash
   gcloud run jobs execute "$SERVICE-admin-bootstrap" --project="$PROJECT" --region="$REGION" --wait
   ```

3. **Connectez-vous.** Lisez le mot de passe généré et ouvrez l'URL :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   echo "$SERVICE_URL"
   ```

   Connectez-vous avec `admin_email` et ce mot de passe, puis modifiez le mot de passe dans vos paramètres utilisateur.
   Le secret n'est que la valeur de *bootstrap* : le modifier ultérieurement ne change pas le compte.

4. **Vérifiez ce que le câblage de démarrage a fourni à Infisical :**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" \
     | grep -A3 -E "name: (ENCRYPTION_KEY|AUTH_SECRET|SITE_URL|HOST|DB_HOST|DB_NAME|DB_USER|REDIS_URL|REDIS_HOST)$"
   ```

   Attendu : `ENCRYPTION_KEY`, `AUTH_SECRET` et `DB_PASSWORD` sont des références à des secrets (aucune valeur
   dans la description du service) ; `SITE_URL` est `https://$SERVICE-<project-number>.<region>.run.app` ;
   `HOST` est `0.0.0.0` ; `DB_HOST` est le répertoire de socket
   `/cloudsql/<project>:<region>:<instance>`, de sorte que le script de démarrage construit `DB_CONNECTION_URI` avec `?host=<socket>&sslmode=disable` ;
   `REDIS_URL` est `redis://<NFS server IP>:6379`. `DB_NAME` et `DB_USER` sont le nom du service
   (tirets transformés en underscores), et non `infisical`.

*État de santé de l'application sur ce module : enregistrement du test du 15/08/2026. La création de l'administrateur est décrite à partir du script du module, et non à partir d'une exécution enregistrée.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Infisical avec son propre compte de service à moindre privilège dans un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la protection optionnelle par refus IAM (IAM deny) et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la protection nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le seul Propriétaire d'un projet ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires pour les alertes de surveillance et les notifications. (par exemple, ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. À utiliser pour appliquer les politiques de marquage organisationnelles telles que le centre de coûts, l'environnement ou l'équipe propriétaire. (par exemple, &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié se voit attribuer uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application. Il ne peut donc pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer de compte sur un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM ne permet qu'à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur doit disposer des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources protégées de cette application lorsque fence_enabled est activé : la personne qui effectue le déploiement et les administrateurs d'urgence (break-glass). (par exemple, ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "security" } # lowercase keys/values
dedicated_service_account_id = "infisical-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: infisical-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~infisical-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Infisical still works under the new identity (its encryption key, auth secret and DB are reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"   # expect 200
```

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet pour tous les secrets des applications du tenant ; le compte dédié est limité aux secrets de cette application spécifique, ce qui l'empêche de lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour observer l'attribution propre au secret :
  `gcloud secrets get-iam-policy "$ENC_SECRET" --project="$PROJECT"`. C'est cette attribution qui permet à la nouvelle identité de lire la clé de chiffrement ; sans elle, la révision ne peut pas démarrer.
- **Protection (visite guidée en lecture seule si vous ne disposez pas des rôles au niveau de l'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les autorisations de l'identité effectuant le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'exécution échoue au stade du plan** avec un message indiquant l'autorisation manquante, avant qu'une quelconque ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une politique de refus qui bloque l'ensemble des principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte l'ensemble des jobs et le service ; effectuez cette opération lors d'une période creuse. Effacer cette valeur replace Infisical sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (sa portée est limitée à l'application) ; ce n'est pas le cas du compte partagé du tenant.
- `support_users` correspondent à de réelles attributions IAM sur le projet, et non pas de simples destinataires par e-mail.
- Le compte partagé du tenant peut lire **la clé de chiffrement de cette application**. Pour un gestionnaire de secrets, c'est la raison primordiale d'exécuter l'application sous un compte de service dédié, et la protection est le mécanisme qui empêche totalement le compte partagé de lire la clé.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par le apply.

---


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et le versionnage de l'application, et suivre la montée en version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · identifier le nom qui ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"infisical"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (par exemple, 'infisical', 'infisical-prod') |
| `display_name` | `"Infisical"` | Yes | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme, la console Cloud Run et les tableaux de bord de surveillance. (par exemple, 'Infisical CMS', 'Infisical Production') |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run ainsi que la documentation de la plateforme. (par exemple, 'Infisical - Open Source Headless CMS and Backend-as-a-Service') |
| `application_version` | `"latest"` | Yes | Tag de version appliqué à l'image conteneur et utilisé pour le suivi du déploiement. Incrémentez cette valeur pour déclencher la construction d'une nouvelle image et une révision. (par exemple, 'latest', 'latest') |
| `site_url` | `""` | Yes | URL publique de l'instance Infisical (par exemple, 'https://secrets.example.com'). Utilisée pour les liens d'invitation/e-mail, le CORS et en tant que cible pour le job CLI d'initialisation de l'administrateur (admin-bootstrap). Par défaut, utilise l'URL Cloud Run déterministe propre au service si le champ est laissé vide. |
| `admin_email` | `"<your-admin-email>"` | Yes | Adresse e-mail du premier compte super-administrateur créé lors de l'initialisation. |
| `admin_organization` | `"Default Organization"` | Yes | Nom de l'organisation créée pour le premier compte super-administrateur initialisé. |

#### Étape 1 — Configurer {#step-1--configure-1}

`application_display_name`/`application_description` dans le lab de référence correspondent ici à des champs masqués du groupe 0 ; les équivalents visibles de ce module sont `display_name` et `description`.

```hcl
display_name        = "Infisical (lab)"                  # free text, safe to change any time
description         = "Secrets manager — module lab walkthrough"
application_version = "v0.162.10"   # an exact release tag; this is the one `latest` already builds
admin_organization  = "Lab Organization"
```

`application_version` alimente l'argument de build `INFISICAL_VERSION` (le tag `FROM`) ; `latest` est traduit vers le `v0.162.10` épinglé, de sorte que le module ne construit jamais une version "latest" arbitraire. Modifier la valeur de `latest` vers le tag exact permet de construire la même version d'Infisical sous un tag que vous pouvez lire, et force une nouvelle révision.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. Le changement de version exécute Cloud Build (~3-5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/infisical:v0.162.10 (or its @sha256 digest)
# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
# The build that produced it, and its INFISICAL_VERSION argument
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
# Infisical still answers, with the same data: sign in again as the administrator
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"
```

`admin_organization` est lu uniquement par le job `admin-bootstrap`. Sur une instance qui est déjà initialisée, le job est ignoré (`--ignore-if-bootstrapped`). Par conséquent, cette modification altère l'environnement du job mais rien au sein d'Infisical ; renommez plutôt l'organisation dans l'interface utilisateur d'Infisical.

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-1}

- Relancez le apply avec la *même* version : aucun nouveau build ni aucune nouvelle révision ne sont créés — une reconstruction nécessite un changement de version.
- `site_url` (également dans le Groupe 3) définit `SITE_URL`, qu'Infisical utilise pour les liens dans les e-mails et les invitations ainsi que pour le CORS, et que le job d'initialisation appelle. Laisser vide utilise la propre URL `run.app` du service, calculée à partir du numéro de projet et de la région. Ne la définissez que lorsque les utilisateurs accèdent à Infisical par un autre moyen (un équilibreur de charge ou un domaine personnalisé, Lab 10).
- `admin_email` se comporte comme `admin_organization` : il est utilisé une seule fois, lors de l'initialisation.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource — y compris le secret de la clé de chiffrement. Un changement entraîne la création d'un tout nouveau service, d'une nouvelle base de données et **d'une nouvelle clé de chiffrement**, tout en rendant les anciens éléments orphelins ou en les détruisant.
- **Ne rétablissez pas une version d'Infisical plus ancienne** que celle en cours d'exécution : Infisical met à jour son schéma de données au démarrage, et effectuer un retour arrière (rollback) de la révision ne rétablit pas l'ancien schéma. Effectuez une sauvegarde (Lab 7) et conservez une copie de la clé de chiffrement avant toute mise à niveau.
- La somme de `application_name` et `tenant_id` doit respecter la limite de 63 caractères pour le nommage — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Rétablissez `display_name = "Infisical"` et la description par défaut. Laissez `application_version` sur le tag exact (il construit la même version que `latest`), ou remettez-le à `latest`, ce qui déclenche une nouvelle construction de la même version.

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Infisical, supprimer les démarrages à froid, contrôler quelle version d'Infisical est compilée et déployer en toute sécurité grâce au découpage du trafic.

**Vous allez :** augmenter le CPU/la mémoire · maintenir une instance active · lire la configuration de build · étiqueter et répartir le trafic entre les révisions · voir quels champs d'exécution sont dynamiques.
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` avec un CPU toujours alloué facture une instance en continu (environ 40 $ US supplémentaires par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Contrôle si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur de l'application Infisical. Utile pour les déploiements par étapes ou les workflows axés sur l'infrastructure. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez 'custom' (par défaut) pour compiler une image Infisical modifiée à partir du code source avec Cloud Build (y compris les scripts de configuration), ou 'prebuilt' pour déployer l'image officielle directement. (par ex. 'prebuilt' ou 'custom') |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer sur Cloud Run. Lorsque container_image_source est défini sur 'custom', laissez vide pour utiliser l'image Infisical intégrée. À remplacer lors du déploiement d'une image personnalisée ou mise en miroir. (par ex. 'us-docker.pkg.dev/my-project/my-repo/infisical:latest') |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = "infisical", build_args = &#123;}, artifact_repo_name = "" }. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (par ex. '1000m' = 1 vCPU) ou en nombres entiers (par ex. '2'). Infisical requiert un minimum de 1 vCPU pour un fonctionnement fiable. (par ex. '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mio ou Gio (par ex. '512Mi', '2Gi'). Infisical (Next.js 16) requiert un minimum de 2Gi — 512Mi provoque des plantages OOM au démarrage. (par ex. '2Gi') |
| `cpu_always_allocated` | `false` | Oui | Si défini sur true, le CPU est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Défini par défaut sur false (facturation basée sur les requêtes) : Infisical dessert ses formulaires et son tableau de bord sur requête ; son pipeline de réponse (e-mails de notification, webhooks, intégrations) ne s'exécute qu'après une réponse à un formulaire. Définissez sur true si vous exécutez des formulaires en direct qui nécessitent des notifications/webhooks en temps réel livrés sans attendre la prochaine requête pour réveiller l'instance. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité à tout moment. Définissez sur 0 pour activer la mise à l'échelle à zéro (les instances s'arrêtent en cas d'inactivité, ce qui réduit les coûts). Définissez sur 1 ou plus pour éliminer les démarrages à froid. (par ex. 0, 1) |
| `max_instance_count` | `3` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coûts et empêche une mise à l'échelle incontrôlée. Sûr au-dessus de 1 pour Infisical — les migrations utilisent un verrou consultatif Postgres distribué et l'authentification est basée sur JWT (pas d'état de session persistant en mémoire). Doit être supérieur ou égal à min_instance_count. (par ex. 8, 20) |
| `container_port` | `8080` | Oui | Port TCP sur lequel l'application Infisical écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Doit correspondre au port sur lequel Infisical se lie. Par défaut : 3000. (par ex. 3000) |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté au plan. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour qu'une requête unique se termine avant de renvoyer un délai d'attente 504. Augmentez cette valeur pour les opérations Infisical de longue durée telles que les transferts de gros assets ou le traitement par lots. Plage valide : 0 à 3600. (par ex. 300) |
| `enable_cloudsql_volume` | `true` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix (au niveau du cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL. Requis lorsque l'application se connecte à Cloud SQL via un chemin de socket. Par défaut : true : avec une connexion TCP à IP directe, le point d'entrée utilise sslmode=require, et le client Infisical/Prisma(pg) actuel VÉRIFIE désormais le certificat du serveur à cet endroit, ce qui échoue face à l'autorité de certification non sécurisée de Cloud SQL sur IP privée (« unable to verify the first certificate » — chaque requête renvoie une erreur 500). Le socket du proxy d'authentification évite cela (le proxy gère le mTLS ; l'application utilise sslmode=disable). À désactiver uniquement pour une connexion TCP à IP directe dont vous savez qu'elle présente un certificat vérifiable. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource du service Cloud Run. À utiliser pour une configuration Cloud Run avancée non exposée en tant qu'attribut Terraform de premier niveau. (par ex. &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource du service Cloud Run. Celles-ci s'ajoutent à resource_labels et peuvent être utilisées pour l'attribution des coûts au niveau du service ou le regroupement opérationnel. (par ex. &#123; category = "production", tier = "frontend" }) |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la dernière révision. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard (par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 cleartext lorsque l'application le prend en charge. (par ex. 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. La configuration de la base de données de l'application doit faire référence à ce chemin lors de l'utilisation de connexions basées sur des sockets. Utilisé uniquement lorsque enable_cloudsql_volume est true. (par ex. '/cloudsql') |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur Infisical dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages dans les environnements de production. À désactiver uniquement si l'image est déjà disponible dans un registre privé. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU
memory_limit         = "4Gi"     # never below 2Gi: Infisical's Next.js build OOMs at 512Mi
min_instance_count   = 1         # no cold starts for CLI/SDK clients fetching secrets
max_instance_count   = 3         # safe above 1: migrations take a Postgres advisory lock, auth is JWT
timeout_seconds      = 300
service_labels       = { tier = "secrets" }
service_annotations  = { "lab/owner" = "<your-email>" }
container_build_config = {
  enabled    = true
  build_args = { INFISICAL_VERSION = "v0.162.10" }   # merged with the module's own build arguments
}
```

`cpu_always_allocated` reste `false` : Infisical répond aux requêtes et ne possède aucune boucle d'arrière-plan sur laquelle ce module s'appuie entre les requêtes. (Sa description parle de « formulaires » (« surveys ») et de « réponses aux formulaires » — texte copié d'un autre module ; cela ne décrit pas Infisical.)

**`container_build_config`** est dynamique sur ce module. Le socle démarre à partir des propres paramètres de build de l'application Infisical (Dockerfile `Dockerfile`, le contexte est le dossier des scripts Infisical, `INFISICAL_VERSION` provenant de `application_version`) et fusionne ce que vous définissez par-dessus, puis ajoute `APP_VERSION`. Le paramètre `enabled = false` ignore le build, de sorte que le service conserve la dernière image.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision** ; la modification de l'argument de build relance Cloud Build uniquement si les entrées de build résolues ont changé. Environ 3 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '3'`, `cpu-throttling: 'true'` (CPU basé sur les requêtes), ainsi que votre étiquette et votre annotation. Avec une instance maintenue au chaud, une requête après 20 minutes d'inactivité ne devrait pas subir de démarrage à froid.

*Vérifié sur `App_CloudRun`, qui appelle le même code de socle ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canary.** Listez les révisions, puis envoyez 10 % vers la plus récente et maintenez 90 % sur la précédente, avec un tag stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, font échouer le plan. Ne procédez au découpage qu'entre des révisions du **même** release d'Infisical — deux releases partagent un même schéma de base de données.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour voir la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` inférieur à 2 Gio : les propres conseils de la variable indiquent que 512Mi fait planter Infisical au démarrage.
- `container_port` doit rester `8080` — le port d'écoute par défaut d'Infisical. La description indique « Defaults to 3000 » ; la valeur par défaut est en réalité 8080, et Cloud Run définit `PORT` à partir de celle-ci.
- **`container_image_source = "prebuilt"` rompt la connexion à la base de données.** Il déploie `infisical/infisical` sans le script de démarrage du module, de sorte que rien ne construit `DB_CONNECTION_URI` à partir des variables discrètes `DB_*` de la plateforme. Conservez `custom`.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14 ; revenir à 0 le supprime.

#### Rétablir {#revert-2}

```hcl
cpu_limit              = "1000m"
memory_limit           = "2Gi"
min_instance_count     = 0
max_instance_count     = 3
timeout_seconds        = 300
traffic_split          = []
service_labels         = {}
service_annotations    = {}
container_build_config = { enabled = true }
```

Le retour arrière crée une révision supplémentaire et arrête l'instance toujours active.

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` d'Infisical, et comprendre l'impact d'une authentification Google (IAP) placée devant une API de secrets sur ses clients machine.

**Vous allez :** restreindre le trafic entrant (ingress) et observer la différence des 404 · choisir un mode de trafic sortant (egress) · lire (ou appliquer) l'IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé sur la dernière valeur lorsque Cloud Armor / CDN est activé (Lab 10). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application Infisical. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge requis. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. Recommandé pour les déploiements internes ou réservés aux administrateurs. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'group:name@example.com'. Préféré aux utilisateurs individuels pour la gestion des accès au niveau de l'équipe. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque l'IAP est activé. (ex. : ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (ingress) (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/status" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Pendant que l'ingress est configuré sur `internal`, le job `admin-bootstrap` ainsi que tout CLI ou SDK situé en dehors du VPC ne peuvent plus non plus atteindre `SITE_URL`. Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/status` renvoie 200.

*Vérifié sur `App_CloudRun`, qui appelle le même code Foundation ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion d'Infisical. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant toute modification. C'est délibéré : activer l'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Infisical accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants d'Infisical (SMTP, intégrations de synchronisation de secrets) via Cloud NAT. Vérifiez que le service répond toujours par 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; la page 404 d'Infisical = mauvais chemin.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le composant `enable_cdn` du Lab 10.
- L'IAP ajoute une connexion en amont d'Infisical ; Infisical nécessite toujours sa propre connexion en aval.
- **L'IAP bloque les clients pour lesquels un gestionnaire de secrets existe.** Le CLI Infisical, les SDK et l'opérateur Kubernetes s'authentifient avec des jetons Infisical et non avec des identités Google, de sorte qu'derrière l'IAP, ils reçoivent également l'erreur 403 — tout comme le job `admin-bootstrap`. N'utilisez l'IAP que pour un déploiement auquel les utilisateurs accèdent via un navigateur ; restreignez plutôt l'accès des machines à l'aide de l'ingress ou de Cloud Armor (Lab 10).

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation de l'IAP rétablit la liaison d'invocation publique.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | voir `variables.tf` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour les configurations Infisical non sensibles telles que les paramètres SMTP, les indicateurs de fonctionnalités (feature flags) ou les points de terminaison d'API. Pour les valeurs sensibles, utilisez secret_environment_variables à la place. (ex. : &#123; EMAIL_SMTP_HOST = "smtp.example.com", EMAIL_SMTP_PORT = "587" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution ; le texte en clair n'est jamais stocké dans l'état Terraform. (ex. : &#123; API_KEY = "my-api-key-secret", DB_PASSWORD = "infisical-db-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est due. Spécifié sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (ex. : '2592000s' pour 30 jours, '7776000s' pour 90 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de procéder aux opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. Augmentez cette valeur si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0–300. (ex. : 30) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui respecte les règles de l'organisation limitant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

**Où vit la clé de chiffrement.** `ENCRYPTION_KEY` est une valeur aléatoire de 16 octets (32 caractères hexadécimaux) que Terraform génère une seule fois et écrit dans le secret `$ENC_SECRET` ; la révision y fait référence comme `API_KEY` ci-dessus :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "name: (ENCRYPTION_KEY|AUTH_SECRET)$"
gcloud secrets versions list "$ENC_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"
```

Attendez-vous à voir les deux en tant que `secretKeyRef` et une version unique de la clé, créée lors du premier déploiement. La valeur est également conservée dans l'état Terraform. Elle survit à chaque **Update**, nouvelle révision, mise à l'échelle à zéro (scale-to-zero) et reconstruction d'image, car le générateur n'a aucune entrée qui change ; il n'est remplacé qu'en cas de remplacement du générateur lui-même — un destroy, ou une modification de `application_name` ou `tenant_id`. Infisical chiffre chaque secret stocké avec cette clé, de sorte que les lignes de PostgreSQL ne sont lisibles qu'en sa présence.

*Vérifié sur `App_CloudRun`, qui appelle le même code Foundation ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le suffixe `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à une rotation. Cela ne s'applique pas à la clé de chiffrement, qui est créée par la configuration d'Infisical et non par ce paramètre.
- **N'ajoutez jamais une nouvelle version à `$ENC_SECRET` et ne surchargez pas `ENCRYPTION_KEY` avec `secret_environment_variables`.** Une clé différente ne rechiffre rien ; Infisical ne peut tout simplement plus déchiffrer les secrets qu'il détient déjà. `AUTH_SECRET` est moins dangereux — le remplacer déconnecte tout le monde.
- Par défaut, Infisical n'envoie aucun e-mail. Ses paramètres de messagerie vont dans `environment_variables` : `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME` et `SMTP_FROM_ADDRESS`, avec `SMTP_PASSWORD` dans `secret_environment_variables` (noms tirés du fichier d'exemple d'Infisical, non testés ici). Les entrées masquées `smtp_*` ne sont pas utilisées.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et savoir comment en restaurer une.

**Vous allez :** modifier le planning de sauvegarde et la rétention · exécuter une sauvegarde à la demande et localiser le fichier · voir comment fonctionne une restauration et quelle clé elle nécessite.
**Temps :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant quand s'exécute le job automatisé de sauvegarde de la base de données et de NFS. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures). |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Ne constitue pas une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Exécute le job `$SERVICE-backup-import` pendant l'apply, en restaurant `backup_file` dans une base de données **vide**. Cette option refuse une base de données contenant déjà des tables. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' pour importer depuis un ID de fichier Google Drive. GCS est recommandé en production pour des raisons de sécurité et de performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension du fichier. Pour les sources GCS, tous les formats sont pris en charge. Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true (par ex., 'sql', 'gz', 'tar'). |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Apply {#step-2--apply-5}

**Mise à jour**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Attendez-vous à trouver le nouveau planning, une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours
(les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime les archives dans `backups/`
plus anciennes que cette période et conserve les trois plus récentes), ainsi qu'un nouveau `backup-<time>.tar.gz`.

*Planning, rétention et export vérifiés sur `Odoo_CloudRun`, Groupe 7 ; non réexécutés sur Infisical.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données. Les valeurs des secrets qu'elle renferme sont chiffrées. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

**La clé ne se trouve pas dans la sauvegarde.** Infisical stocke chaque valeur de secret sous la clé `ENCRYPTION_KEY`. Le nouveau site doit l'obtenir lors de son **premier** déploiement ; sur un site existant, le paramètre ne change rien. Avec une autre clé, l'importation s'arrête avant de modifier quoi que ce soit. La sortie `data_key_secrets` de l'ancien déploiement nomme le secret ; lisez la valeur avec `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **une autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais
   ne démarre pas Infisical.
   Transmettez-lui l'ancienne clé dès à présent :

   ```hcl
   restore_data_keys = { ENCRYPTION_KEY = "<the old key>" }
   ```

3. Copiez le fichier d'un bucket à l'autre (de cette manière, il conserve sa note concernant la clé). `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant qu'Infisical ne démarre :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site et **ouvrez la valeur d'un secret** : la lecture d'une valeur est ce qui prouve que la clé et les données correspondent. Les mots de passe de l'ancien site s'appliquent, y compris celui de l'administrateur ; le mot de passe du secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Infisical.*

#### Pour aller plus loin {#explore-further-5}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`.
- Déclenchez le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Sauvegardez la clé en même temps que les données.** Un dump ne contient que des valeurs chiffrées. Copiez la clé dans un endroit
  que vous contrôlez, en dehors de ce projet, chaque fois que vous effectuez une sauvegarde que vous pourriez restaurer ailleurs :
  `gcloud secrets versions access latest --secret="$ENC_SECRET" --project="$PROJECT"`. Une
  importation dans un autre déploiement Infisical s'arrête à moins que ce déploiement n'ait été créé avec la même clé.

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'interrompt avec le message *"already has … tables, so the backup was not restored"*, et l'apply échoue. Définissez `enable_backup_import = false` et relancez l'apply.
- **La clé accompagne le déploiement.** La destruction du déploiement supprime `$ENC_SECRET`, et un
  nouveau déploiement portant le même nom supprime d'abord tout secret résiduel de ce nom, puis
  génère une **nouvelle** clé. Un dump conservé à partir de l'ancien déploiement devient alors illisible sans la copie de la clé que vous avez effectuée ci-dessus.
- `backup_file` est un nom de fichier, pas un URI. Un nom incorrect fait échouer le job d'importation, et par conséquent l'apply.
- Une importation qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir le Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.
- `backup_uri` n'a aucun effet sur ce module : l'importation lit uniquement `backup_file`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses actions (et ses non-actions), et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion via Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses composants associés · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Temps :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements de staging/prod de Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion Cloud Build v2 GitHub et un déclencheur (trigger) de push. Nécessite `github_repository_url` (vérification au moment du plan) et un token ou un token existant stocké. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. Pour le générer : GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Portées requises : repo, admin:repo_hook, workflow, read:user, user:email, read:org. S'exclut mutuellement avec github_app_installation_id. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build, utilisé comme alternative à un Personal Access Token pour l'authentification auprès de GitHub. Pour le trouver : GitHub Settings → Applications → Configure Google Cloud Build → copiez l'ID depuis l'URL (par ex., .../installations/12345678). S'exclut mutuellement avec github_token. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD des déploiements directs Cloud Build vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Permet une livraison progressive contrôlée avec des approbations optionnelles entre les étapes. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy déployant automatiquement vers dev ; la promotion vers staging et prod s'effectue via la console Cloud ou 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible (target) Cloud Deploy et le service Cloud Run associé. Les noms des étapes deviennent des noms de profils Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est à true. Pipeline par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique l'exige via des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe) :

```hcl
enable_binary_authorization = true
```

CI/CD (externe — uniquement si vous possédez un dépôt et des identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Apply {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas modifiable sans risque : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à trouver un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

*Vérifié sur `App_CloudRun`, qui appelle le même code Foundation ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur fonctionnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; ceci est configuré dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, y compris pour les retours arrière (rollbacks).
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image de la même manière que le chemin direct.
- Le token GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false` et `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont retirés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le bucket du Lab 11 (`gcs-$SERVICE-assets`) ; créez-le d'abord avec l'étape 1 du Lab 11 si ce n'est pas déjà fait, ou utilisez n'importe quel bucket du projet.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le job `$SERVICE-custom-sql`, en exécutant chaque `.sql` sous le chemin dans l'ordre lexicographique. Nécessite un bucket, un chemin et une base de données (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est défini sur true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est défini sur true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Oui | `true` s'exécute en tant qu'utilisateur root de l'instance au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue de manière explicite :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-assets/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-assets"   # paste the real bucket name ($SERVICE expanded)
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

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

*Vérifié sur `Odoo_CloudRun` et, de bout en bout sur le chemin sans staging, sur `Authentik_CloudRun` (test Cloud Run du 15/08/2026, module 7) ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges à l'échelle de l'instance sur une instance **partagée**.
- Conservez vos scripts dans vos propres tables. Les tables d'Infisical contiennent des valeurs chiffrées et sont gérées par ses migrations ; y écrire par SQL contourne son chiffrement.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-assets/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor et CDN (Groupe 10) {#lab-10--cloud-armor--cdn-group-10}

> **Objectif :** placer un équilibreur de charge HTTPS global (Global HTTPS Load Balancer) doté d'un WAF Cloud Armor et d'un CDN en amont du service, et prouver que le WAF bloque les attaques.

**Vous allez :** voir la protection CDN-without-Armor se déclencher · provisionner l'équilibreur de charge, la stratégie et un certificat nip.io sans configuration · confirmer que la stratégie est rattachée et que le CDN est activé · observer une sonde XSS se transformer en une erreur 403 · voir l'URL directe `run.app` fermée.
**Temps :** 30 à 40 min (l'émission du certificat prend 10 à 30 min) · **Coût :** **oui** — les règles de transmission, une IP globale et la stratégie Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun ; un domaine personnalisé est optionnel et nécessite le contrôle du DNS.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une stratégie de sécurité WAF (Web Application Firewall) Cloud Armor sur l'équilibreur de charge de l'application. Offre une protection contre les attaques Web courantes, notamment les menaces du Top 10 de l'OWASP, l'atténuation des attaques DDoS et des contrôles de liste blanche/noire d'adresses IP. Nécessite qu'un équilibreur de charge soit configuré. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour mettre sur liste blanche des plages IP de bureau ou de VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Oui | Liste de noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global pour mettre en cache les ressources statiques et les réponses d'API aux emplacements de périphérie (edge) de Google. Réduit la latence pour les utilisateurs finaux et déleste le service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-8}

1. *(Vérification de la protection.)* Soumettez `enable_cdn = true` seul : le plan échoue — il n'y a pas d'équilibreur de charge auquel rattacher le CDN.
2. Définissez :

```hcl
enable_cloud_armor = true
enable_cdn         = true
admin_ip_ranges    = ["203.0.113.0/24"]   # a SPECIFIC trusted range (documentation range here) — never 0.0.0.0/0
# application_domains = ["app.<your-domain>"]   # optional: then add a DNS A record to the LB IP
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Crée environ 17 ressources (~5 à 8 min). L'accès (ingress) du service change, de sorte que l'URL `run.app` se ferme.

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
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/status"   # expect 200
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Testez ensuite le WAF. Prévoyez **5 à 10 minutes après l'apply** pour que les règles prennent effet :

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                        # expect 200
```

Un code 200 provenant de `/api/status` via l'équilibreur de charge prouve que LB → Cloud Armor → NEG sans serveur → Cloud Run ;
la connexion sur `https://$LB_HOST/` prouve également la base de données. Les sondes de santé de backend ne sont pas prises en charge
pour les NEG sans serveur, la réponse HTTP constitue donc le seul signal.

**Pointez Infisical vers sa nouvelle adresse.** `SITE_URL` nomme toujours l'URL `run.app`, que l'équilibreur de charge vient de fermer. Définissez `site_url = "https://<LB_HOST>"` (l'hôte nip.io ou votre domaine personnalisé) lors d'une seconde mise à jour afin que les liens, CORS et le job `admin-bootstrap` utilisent l'adresse que les utilisateurs atteignent réellement.

*Vérifié sur `App_CloudRun`, qui appelle le même code Foundation ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-8}

- `curl -sI "http://$LB_HOST/"` renvoie une redirection vers `https://$LB_HOST/` — préservation de l'hôte. Un appel par IP brute provoque une non-concordance de certificat ; utilisez toujours l'hôte nip.io.
- Les règles du WAF inspectent les corps de requêtes et les chaînes de requête (query strings). L'API d'Infisical transporte des valeurs secrètes arbitraires, de sorte qu'une valeur ressemblant à une chaîne d'attaque pourrait être bloquée ; cela n'a pas été mesuré sur Infisical — surveillez les logs de Cloud Armor pour détecter les `403` provenant de vrais clients.
- Récupérez la même ressource statique deux fois et recherchez un en-tête `Age` pour observer la mise en cache du CDN. Ne comptez pas sur le CDN pour les réponses d'API ; les réponses transportant des secrets ne doivent pas être mises en cache.

#### Points de vigilance {#watch-out-for-8}

- Ne laissez pas une requête vers l'URL directe `run.app` servir de signal de santé — elle est fermée par conception une fois que le LB est activé.
- Le certificat d'un domaine personnalisé reste `PROVISIONING` tant que son enregistrement DNS A ne pointe pas vers `$LB_IP`.
- Ne mettez jamais `0.0.0.0/0` dans `admin_ip_ranges` ; cela dispense tout le monde du WAF.

#### Rétablir {#revert-8}

```hcl
enable_cdn         = false
enable_cloud_armor = false
admin_ip_ranges    = []
site_url           = ""      # back to the run.app URL
```

L'équilibreur de charge, le certificat, l'IP et la stratégie sont détruits et l'accès (ingress) revient à votre valeur `ingress_settings` (`all`), rouvrant l'URL `run.app`. Si vous avez utilisé un domaine personnalisé, supprimez vous-même son enregistrement DNS.

---


---

### Lab 11 — Stockage, système de fichiers et registre d'images (Groupe 11) {#lab-11--storage-filesystem--image-registry-group-11}

> **Objectif :** provisionner un bucket d'application, le monter dans le conteneur avec GCS Fuse et prouver que les écritures effectuées via le point de montage aboutissent dans le bucket.

**Vous allez :** créer un bucket versionné · le monter sur un chemin · écrire à travers le point de montage depuis un job et lire l'objet avec `gcloud` · voir quels paramètres de registre s'appliquent sur un socle.
**Durée :** 20 à 30 min · **Coût :** faible (stockage de buckets) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au nom du projet et de l'application), une classe de stockage, le versionnage, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est défini sur true. Exemple : [&#123; name_suffix = "data", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "assets", bucket_name = "my-assets-bucket", mount_path = "/infisical/uploads", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés CMEK du projet / `storage-key` s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où cela modifie l'état KMS du projet. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"            # bucket gcs-$SERVICE-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                    # same as name_suffix, so bucket_name can be left empty
  mount_path = "/mnt/assets"
}]
cron_jobs = [{                             # a paused probe job that writes through the mount
  name              = "gcs-probe"
  schedule          = "0 0 1 1 *"
  paused            = true
  image             = "busybox:1.36"
  command           = ["sh", "-c"]
  args              = ["date > /mnt/assets/written-by-job.txt; ls -l /mnt/assets"]
  mount_gcs_volumes = ["assets"]
}]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update**. Crée le bucket et ses attributions IAM, une nouvelle révision avec le montage Fuse et le job de sonde (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
# The bucket exists with the derived app-scoped name and versioning on
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" --format=yaml | grep -iE "^name|versioning|public_access|uniform"

# The revision mounts it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -B2 -A4 "gcs-$SERVICE-assets"

# Write through the mount, then read the object directly from the bucket
gcloud run jobs execute "$SERVICE-gcs-probe" --project="$PROJECT" --region="$REGION" --wait
gcloud storage cat "gs://gcs-$SERVICE-assets/written-by-job.txt"     # expect the job's timestamp
```

*Vérifié sur `App_CloudRun`, qui appelle le même code de socle ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-9}

- Téléchargez un fichier avec `gcloud storage cp` et réexécutez le job : il apparaît dans la sortie de job `ls` — le point de montage voit les objets écrits par d'autres clients.
- Définissez `readonly = true` sur le volume et réexécutez le job : l'écriture échoue.
- Ajoutez `manage_storage_kms_iam = true` et vérifiez le trousseau de clés : `gcloud kms keys list --keyring="$PROJECT-cmek-keyring" --location="$REGION" --project="$PROJECT"`.

#### Points de vigilance {#watch-out-for-9}

- **`storage_buckets` n'est pas update-safe.** La suppression ou le renommage d'une entrée détruit ce bucket et, avec `force_destroy = true` (la valeur par défaut), son contenu disparaît avec lui. Définissez `force_destroy = false` pour les données que vous devez conserver.
- Une entrée `gcs_volumes` dont le `name` ne correspond à aucun `name_suffix` et n'a aucun `bucket_name` ne monte rien d'utile. Ne construisez jamais à la main un nom de bucket à partir du préfixe de locataire — les buckets sont délimités par application (`gcs-$SERVICE-…`).
- GCS Fuse n'offre pas de verrouillage POSIX et présente une latence plus élevée ; il convient aux ressources (assets) et aux logs, pas aux bases de données.
- Infisical lui-même n'écrit aucun fichier. Le bucket par défaut `gcs-$SERVICE-data` et tout montage que vous ajoutez sont destinés à votre propre usage ; rien de ce qu'Infisical stocke ne s'y retrouve.
- Sur un socle `Services_GCP`, l'image est poussée vers le registre **partagé**, que ce module ne gère pas ; par conséquent, `max_images_to_retain`, `delete_untagged_images` et `image_retention_days` n'y ont aucun effet. Ils s'appliquent uniquement au registre que le module crée en mode autonome (standalone).

#### Rétablir {#revert-9}

Définissez d'abord `gcs_volumes = []` et `cron_jobs = []` et appliquez (apply) ; définissez ensuite `storage_buckets = []` et appliquez (apply) — le formulaire avertit que cela détruit `gcs-$SERVICE-assets` et son contenu, ce qui est attendu ici.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver et utiliser l'identité de base de données de l'application, l'exposer sous les noms attendus par une application et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique des mot de passe et l'exécuter de bout en bout.
**Durée :** 30 à 40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `db_name` | `"infisical"` | Oui | Nom de la base de données PostgreSQL à créer au sein de l'instance Cloud SQL. Injecté dans l'application Infisical en tant que variable d'environnement DB_DATABASE. — le renommage nécessite une migration manuelle des données. (par ex., 'infisical', 'infisical_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"infisical"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Infisical. Injecté dans l'application en tant que variable d'environnement DB_USER. Le mot de passe est généré automatiquement, stocké dans Secret Manager et injecté en tant que DB_PASSWORD. (par ex., 'infisical', 'infisical_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `"POSTGRES_15"` | **Non** | Type de base de données : MYSQL, POSTGRES, SQLSERVER (ou des versions spécifiques telles que MYSQL_8_0, POSTGRES_15). (par ex., 'MYSQL' ou 'POSTGRES') |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16 à 64). Le modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir la section *Watch out for*. |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu de procéder à la découverte. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (inline, autonome uniquement). |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation de mot de passe de base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données subit une rotation selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour qu'il prenne en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte. (par ex., 90) |

#### Étape 1 — Configurer {#step-1--configure-10}

Ces champs d'alias se trouvent dans le groupe 0 de ce module et sont donc masqués dans le formulaire ; le module les transmet au socle, et ce lab montre ce qu'ils font. Infisical lui-même ne lit que `DB_CONNECTION_URI`, que son script de démarrage construit à partir de `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_NAME` et `DB_PASSWORD`.

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_user_env_var_name     = "MYAPP_DB_USER"
db_name_env_var_name     = "MYAPP_DB_NAME"
db_port_env_var_name     = "MYAPP_DB_PORT"
db_password_env_var_name = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute les alias (nouvelle révision) ainsi que le job de rotation, le service de répartition (dispatcher), le déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `MYAPP_DB_HOST = <private IP>` (égal à `DB_IP`). **Ils sont en désaccord intentionnel** : une application connectée à l'alias se connecte via TCP à l'IP privée ; celle qui lit `DB_HOST` utilise le socket. `MYAPP_DB_PASSWORD` est une référence de secret.

Faites maintenant pivoter le mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version `ENABLED`, la précédente étant `DISABLED` (conservée pour le retour arrière / rollback). Infisical lit le mot de passe une seule fois, au démarrage (le script de démarrage l'intègre dans `DB_CONNECTION_URI`) ; par conséquent, une instance en cours d'exécution conserve l'ancien mot de passe jusqu'à ce qu'elle soit remplacée. Pour prouver qu'une nouvelle instance utilise le nouveau mot de passe, effectuez un **Update** avec une modification anodine (par ex., `environment_variables = { ROTATION_CHECK = "1" }`), attendez la nouvelle révision et connectez-vous.

Cela fait pivoter uniquement le mot de passe de la **base de données**. La clé de chiffrement et le secret d'authentification ne sont pas touchés par cette opération, et ne doivent pas l'être.

*Vérifié sur `Odoo_CloudRun`, un module PostgreSQL sur le même socle ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez (apply) : aucune base de données `labdb` n'apparaît et `DB_NAME` reste inchangé. Le socle nomme la base de données et l'utilisateur d'après le service et ne lit jamais ces valeurs.
- La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données contient toujours l'ancien mot de passe. Récupérez la situation en réexécutant le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Maintenez `database_type` à `POSTGRES_15`.** Contrairement à certains wrappers, celui-ci transmet le champ au socle, ce qui lui permet réellement de choisir le moteur — et le formulaire propose `MYSQL` et `NONE`. Infisical ne prend en charge que PostgreSQL et son script de démarrage construit un URI `postgresql://`, de sorte que toute autre valeur le prive d'une base de données fonctionnelle.
- `enable_cloudsql_volume = false` (Lab 4) bascule sur l'IP privée avec `sslmode=require` ; la description de la variable elle-même indique que le client d'Infisical rejette alors le certificat Cloud SQL. Conservez le socket.

#### Rétablir {#revert-10}

Remettez les cinq champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis appliquez (apply). Le job de rotation, le répartiteur (dispatcher), le déclencheur et le compte de service du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

**`db_name` et `db_user` ne nomment rien.** Tous deux sont transmis à la configuration de l'application Infisical, puis au socle, mais ce dernier nomme la base de données et l'utilisateur d'après le service (`$SERVICE` avec des tirets bas (_C_ à la place des traits d'union) et ne lit jamais ces valeurs. Ils sont inertes, quelles que soient leurs descriptions concernant `DB_DATABASE`.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajoutez vos propres jobs uniques et récurrents autour d'Infisical sans perdre les
> jobs essentiels `db-init` et `admin-bootstrap` du module.

**Vous allez :** enchaîner votre propre job après les jobs intégrés · ajouter un job nocturne qui
vérifie l'endpoint de statut d'Infisical · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les utilisations courantes incluent les migrations de schéma de base de données, le chargement de données initiales (seed) et la compilation d'assets. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "db-migrate", image = "infisical/infisical:latest", command = ["npx", "infisical", "database", "migrate:latest"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le planning au format cron, les limites de ressources et des montages de volume NFS ou GCS optionnels. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "cache-purge", schedule = "0 */4 * * *", image = "infisical/infisical:latest", command = ["npx", "infisical", "cache", "clear"] }]. |

#### Étape 1 — Configurer {#step-1--configure-11}

Vos jobs s'exécutent parallèlement aux deux jobs propres au module. Les chemins sont
relatifs au module socle. Renseignez l'URL de votre service et le nom du secret contenant le mot de passe administrateur
(`echo $SERVICE_URL $ADMIN_SECRET` ; utilisez le nom court du secret, c'est-à-dire le dernier segment du chemin).

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u && echo 'lab init job ran after db-init'"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "status-check", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["wget -q -O - <your SERVICE_URL>/api/status && echo"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-status-check` et le déclencheur du planificateur (scheduler), et exécute les
jobs `execute_on_apply` dans l'ordre des dépendances (`db-init` → `lab-marker`). Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT"
gcloud logging read "resource.labels.job_name=\"$SERVICE-status-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the /api/status body
```

Attendu : chaque job répertorié présente une exécution réussie, `lab-marker` se terminant après `db-init` ;
le planificateur est `ENABLED` avec votre expression cron, et l'exécution manuelle renvoie le corps du statut dans les logs.
`admin-bootstrap` ne montre aucune nouvelle exécution — il ne s'exécute jamais lors d'un apply.

*Vérifié sur `App_CloudRun`, qui appelle le même code Socle ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-11}

- Exécutez `admin-bootstrap` manuellement : sur une instance amorcée, il indique un succès
  sans rien modifier (`--ignore-if-bootstrapped`).
- Définissez `paused = true` sur le job cron et réappliquez (re-apply) : le planificateur reste en place, mais ne se déclenche pas.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** des jobs intégrés `db-init` et `admin-bootstrap`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Le champ `secret_env_vars` d'un job attend les **noms** de secrets Secret Manager ; l'exemple
  `admin-bootstrap` nécessite le vrai nom du secret du mot de passe administrateur.
- Les jobs d'initialisation contournent le point d'entrée (entrypoint) du conteneur d'Infisical ; ce sont de simples conteneurs exécutant votre commande.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []   # back to the module's db-init and admin-bootstrap
cron_jobs           = []
```

Les jobs `lab-marker` et `status-check` ainsi que le déclencheur du planificateur sont supprimés.

---


---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les choix de sondes d'Infisical, configurer un test de disponibilité (uptime check) qui vous alerte, et ajouter
> votre propre alerte de métrique.

**Vous allez :** inspecter les sondes en direct · créer un test de disponibilité sur `/api/status` ·
ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) Cloud Run, qui détermine quand le conteneur Infisical est prêt à recevoir du trafic après son démarrage. Cloud Run ne dirige pas de requêtes vers l'instance tant que cette sonde n'a pas réussi. Utilise l'endpoint '/api/status' qui reflète l'état de préparation de l'application Infisical et de sa base de données. Exemple : &#123; enabled = true, path = "/api/status", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 20, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) Cloud Run, qui vérifie périodiquement si le conteneur Infisical en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Utilise l'endpoint '/api/status' qui reflète l'état de l'application en direct. Exemple : &#123; enabled = true, path = "/api/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage standard App_CloudRun passée directement au service Cloud Run. Contrôle la sonde de démarrage au niveau du service indépendamment de la variable spécifique à Infisical `startup_probe` (qui est transmise à Infisical_Common et configure la sonde du conteneur d'application). Ajustez `startup_probe` pour le comportement de la sonde spécifique à Infisical ; n'utilisez cette variable que pour des surcharges de sonde de service Cloud Run de bas niveau. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 0, timeout_seconds = 240, period_seconds = 240, failure_threshold = 1 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) standard App_CloudRun passée directement au service Cloud Run. Contrôle la sonde de vivacité au niveau du service indépendamment de la variable spécifique à Infisical `liveness_probe` (qui est transmise à Infisical_Common et configure la sonde du conteneur d'application). Ajustez `liveness_probe` pour le comportement de la sonde spécifique à Infisical ; n'utilisez cette variable que pour des surcharges de sonde de service Cloud Run de bas niveau. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/status", initial_delay_seconds = 0, timeout_seconds = 1, period_seconds = 10, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application Infisical depuis plusieurs emplacements mondiaux. Déclenche une alerte si l'endpoint devient injoignable. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

Les sondes en direct proviennent de `startup_probe` et `liveness_probe`. Par défaut, la sonde de démarrage est en
**TCP** sur le port 8080 bien que son champ `path` indique `/api/status`, et la sonde de vivacité est
**désactivée** : les commentaires du module indiquent que `/api/status` renvoie un code autre que 2xx jusqu'à ce qu'Infisical
signale qu'il est pleinement prêt. Par conséquent, une sonde de démarrage HTTP ne réussirait jamais et une sonde de vivacité HTTP
redémarrerait un conteneur sain. Les deux descriptions affirment toujours qu'elles utilisent `/api/status`.
`startup_probe_config` et `health_check_config` ne sont pas utilisés.

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/status", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "infisical-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte,
puis déploie une nouvelle révision suite à la modification de l'instance. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : un `startupProbe` avec `tcpSocket` et aucun `livenessProbe` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/api/status` ciblant l'hôte du service (ou le nom d'hôte du
répartiteur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-infisical-request-volume`. Dans la console,
**Monitoring → Uptime checks** (Tests de disponibilité) affiche les résultats du test provenant de plusieurs régions en quelques minutes.

*Vérifié sur `App_CloudRun`, qui appelle le même code Socle ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez (re-apply) : le test de disponibilité est supprimé. C'est intentionnel — un
  test ciblant un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est arrêté pendant qu'il dort, soit le maintient actif
  tout en le facturant silencieusement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — confirmant ainsi quels champs
  sont modifiables à chaud.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
- qu'un test externe échouerait indéfiniment alors que le service est sain.
- Ne basculez pas la sonde de démarrage vers du HTTP `/api/status` et n'activez pas la sonde de vivacité HTTP sans
  l'avoir testé au préalable sur un déploiement de lab : la raison documentée par le module pour l'utilisation de TCP est que la vérification HTTP
  empêchait le service de devenir prêt.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---


---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module transmet à l'application concernant Redis, et comment la configuration d'un mot de passe modifie ce comportement.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis comme backend de cache et de limitation de taux (rate-limiting) pour Infisical. Lorsque cette valeur est définie sur true et qu'aucun redis_host n'est fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. Recommandé pour les déploiements de production afin d'améliorer les temps de réponse de l'API et de prendre en charge la mise à l'échelle horizontale. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Infisical pour la mise en cache et la limitation de taux. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est défini sur true. Remplacez par un hôte Redis externe tel qu'une instance Memorystore (par ex., '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. Infisical l'utilise pour se connecter lors des opérations de cache et de limitation de taux (par ex., '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH), définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

Infisical lit `REDIS_URL`. Dans la configuration de base, avec `redis_auth` vide, le socle injecte
`REDIS_URL = redis://<NFS server IP>:6379` (la machine virtuelle NFS héberge également Redis). Définir `redis_auth`
modifie la source : le socle cesse d'injecter `REDIS_URL`, et la configuration d'Infisical
stocke à la place son propre `REDIS_URL` avec le mot de passe dans un secret Secret Manager. Cette URL est construite
au moment du plan à partir de `redis_host`, qui sur ce module ne peut pas recourir par défaut au serveur NFS — avec
`redis_host` vide, elle devient `127.0.0.1`. **Par conséquent, `redis_auth` nécessite un `redis_host` explicite.**

Utilisez l'adresse IP du serveur NFS que vous avez relevée dans la configuration de base (`REDIS_HOST`) ou votre propre serveur Redis :

```hcl
enable_redis = true
redis_host   = "<redis host or NFS server IP>"
redis_port   = "6379"
redis_auth   = "lab-redis-secret"         # only if that Redis really requires this password
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Crée le secret de l'URL Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
gcloud secrets list --project="$PROJECT" --filter="name~infisical-redis" --format="value(name)"
```

| `redis_auth` | Ce qui parvient à Infisical |
|---|---|
| `""` (base) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` en clair = `redis://<ip>:6379` provenant du socle |
| défini | `REDIS_HOST`, `REDIS_PORT`, `REDIS_AUTH` en tant que secret, et `REDIS_URL` en tant que **référence de secret** pointant vers le secret `…-infisical-redis` de la configuration d'Infisical |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.
Confirmez ensuite qu'Infisical répond toujours (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"`)
et consultez les journaux de révision pour détecter d'éventuelles erreurs de connexion Redis.

*Vérifié sur `App_CloudRun` pour l'injection
du socle ; le secret `REDIS_URL` propre à la configuration d'Infisical n'a pas été testé dans
les enregistrements.*

#### Pour aller plus loin {#explore-further-13}

- Comparez la valeur du secret avec l'hôte que vous avez défini : `gcloud secrets versions access latest --secret="<the …-infisical-redis secret>" --project="$PROJECT"`.

#### Points de vigilance {#watch-out-for-13}

- **`redis_auth` avec un `redis_host` vide pointe Infisical vers `127.0.0.1`.** Il n'y a pas de serveur Redis
  au sein d'une instance Cloud Run ; le déploiement réussit, mais Infisical ne peut pas joindre Redis.
- Le serveur Redis du serveur NFS partagé n'est pas configuré avec un mot de passe par ce module. Définir
- `redis_auth` sur celui-ci génère une URL dont le mot de passe n'est pas attendu par le serveur ; n'utilisez
  `redis_auth` qu'avec un serveur Redis configuré à cet effet.
- `redis_port` et `redis_auth` décrivent le serveur mais ne le modifient pas.
- Ne définissez pas `enable_redis = false` : Infisical utilise Redis, et sans lui, il n'y a pas de `REDIS_URL`.

#### Rétablir {#revert-13}

```hcl
redis_host = ""
redis_port = "6379"
redis_auth = ""
```

Le paramètre `REDIS_URL` en clair du socle réapparaît et le secret Redis d'Infisical est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation détaillée des audits et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur doit disposer de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier requiert `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien en externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsque cette valeur est définie sur true, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, ce qui empêche l'exfiltration de données. Nécessite l'existence préalable d'un périmètre VPC-SC dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR pour le niveau d'accès réseau ; vide = découverte des sous-réseaux du VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` tant que les journaux ne sont pas propres. |
| `organization_id` | `""` | Oui | ID numérique de l'organisation ; requis pour les projets situés dans un dossier. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements soumis à des exigences de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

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

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit néanmoins.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié sur `App_CloudRun`, qui appelle le même code de socle ; non réexécuté sur Infisical.*

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir le bon fonctionnement (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs de min/max instances et en cliquant sur **Update** (mettre à jour) sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle relève donc d'une modification de configuration et non d'une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant le champ de version via **Update** (mettre à jour) sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données ne sont plus synchronisés (par exemple après une modification de la longueur du mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également réexécutés à chaque **Update** (mise à jour).

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée utilise généralement uniquement une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe issu de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveiller les quotas régionaux.** Un service permanent (always-on) monopolise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** (mettre à jour) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de comptabiliser `Ready`.

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et consultez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et consultez Alertes (Alerting) → Politiques (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme, qui ne changent pas selon la charge de travail déployée dans le conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche définitivement la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — erreur 404 de l'application, erreur 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`) ou erreur 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **La connexion fonctionne mais les valeurs secrètes ne s'ouvrent pas :** la base de données et la clé de chiffrement ne correspondent plus — sauvegarde restaurée sans la clé du site d'origine, ou `ENCRYPTION_KEY` modifié. Comparez `gcloud secrets versions list "$ENC_SECRET"` avec ce qui est attendu (Labs 6, 7).
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit correspond à une nouvelle tentative sans SSL par psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Erreurs Redis après avoir configuré `redis_auth` :** le paramètre `REDIS_URL` de la configuration d'Infisical utilise `redis_host`, ou `127.0.0.1` lorsqu'il est vide (Lab 21).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` à travers le frontal ; utilisez `/api/status` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour être effectives après le apply (Lab 10).
- **Échec du plan sur IAP, la barrière (the fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes-fous se déclenchent avant toute modification (Labs 2, 5, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour le journal du build en échec sous Cloud Build → Historique (History).
- **403 / erreurs de permissions :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Lorsqu'une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services permanents ; réduisez d'autres services avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page des **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete** (supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple suite à des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie simplement le déploiement). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments qui n'appartiennent pas au module — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket disparaissent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur (serverless IP) du service — patientez 20 à 30 minutes et relancez **Delete** (supprimer).

---

### Notes spécifiques à Infisical pour les tâches 3 à 6 {#infisical-specific-notes-for-tasks-36}

- **Vérifiez l'administrateur à chaque nouveau déploiement.** Le serveur le crée lors de son démarrage. Vérifiez
  qu'il existe (tâche 2, étape 2) avant de partager l'URL ; le job `admin-bootstrap` répète
  l'étape.
- **La clé de chiffrement est le déploiement.** `ENCRYPTION_KEY` réside dans Secret Manager
  (`$ENC_SECRET`) et dans l'état Terraform, et survit à chaque mise à jour, révision et reconstruction.
  N'y ajoutez jamais de version et ne la remplacez jamais. Avant toute opération détruisant le déploiement, copiez-la
  en même temps qu'un export de base de données ; aucun des deux n'est utile sans l'autre.
- **Mise à niveau d'Infisical.** Définissez `application_version` sur un tag de version exact (Lab 3). Infisical
  migre son schéma au démarrage du serveur. Effectuez d'abord une sauvegarde et une copie de la clé : une
  migration ne peut pas être annulée par un retour arrière (rollback) de la révision.
- **Pas d'e-mail par défaut.** Le module ne transmet aucun paramètre SMTP, les invitations et les
  réinitialisations de mot de passe ne sont donc pas envoyées par e-mail tant que vous ne fournissez pas les variables SMTP propres à Infisical (Lab 6).
- **Suppression (tear-down).** La destruction du déploiement supprime la base de données et les trois secrets Infisical,
  y compris la clé de chiffrement. Un déploiement ultérieur portant le même nom obtient une **nouvelle** clé, de sorte que
  les données restaurées à partir d'une ancienne sauvegarde ne peuvent pas être déchiffrées, à moins d'avoir conservé l'ancienne clé et de l'avoir fournie au nouveau déploiement (Lab 7, étape 4).

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

Plusieurs d'entre elles sont déclarées mais **non transmises** par ce module, leur définition n'a donc aucun effet
ici : `enable_nfs`, `nfs_mount_path`, `nfs_instance_name`, `nfs_instance_base_name` (Infisical
n'écrit aucun fichier ; le module désactive NFS), `smtp_host`, `smtp_port`, `smtp_user`,
`smtp_password`, `smtp_secure_enabled`, `mail_from` (aucun e-mail n'est configuré — voir le Lab 6),
`cubejs_api_url`, `hub_api_url`, `service_url_env_var_name` (`SITE_URL` est défini par `site_url`
à la place), `additional_containers`, `additional_services`, `container_resources` (utilisez
`cpu_limit`/`memory_limit`), `enable_postgres_extensions`, `postgres_extensions`,
`enable_mysql_plugins`, `mysql_plugins`, `application_display_name`, `application_description`,
`application_database_name`, `application_database_user`, `binauthz_evaluation_mode`,
`max_revisions_to_retain`, `job_execution_wait_timeout`, `network_name`, `nfs_volume_name` et
`prereq_subnet_cidr_override`.

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier, sauf en cas de personnalisation du module. (par ex., « Infisical : Déployez la gestion open source de secrets Infisical sur Google Cloud Run avec PostgreSQL géré, Redis et des migrations automatisées. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. (par ex., 'https://docs.radmodules.dev/docs/modules/Infisical_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. (par ex., ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le parcours de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais demandée d'elle-même par une chaîne de dépendances automatisée. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (par ex., ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (par ex., 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur true, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Indique si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il soit répertorié publiquement dans le catalogue ; false le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant celui-ci. Lorsque le paramètre est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs pouvant afficher et déployer ce module, indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs chargés de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions desservant activement du trafic ne sont jamais supprimées. Définissez sur 0 pour désactiver le nettoyage. (par ex., 7) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur true et que Services_GCP n'a pas préconfiguré la politique. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_nfs` | `false` | **Non** | Approvisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. À utiliser pour le stockage de fichiers Infisical, tels que les ressources et les médias téléchargés. Lorsqu'il est activé, configurez le chemin de montage du conteneur à l'aide de nfs_mount_path. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Infisical lira et écrira les fichiers partagés sur ce chemin. Utilisé uniquement lorsque enable_nfs est défini sur true. (par ex., '/mnt/nfs', '/mnt', '/data') |
| `nfs_instance_name` | `""` | **Non** | Cible une machine virtuelle NFS spécifique au lieu d'utiliser la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une machine virtuelle NFS intégrée (inline) (mode autonome uniquement). |
| `cubejs_api_url` | `"http://localhost:4000"` | Oui | URL que l'application Infisical utilise pour atteindre l'API Cube.js (requise à partir de la v5+). Valeur par défaut : http://localhost:4000. |
| `hub_api_url` | `"http://localhost:8080"` | Oui | URL que l'application Infisical utilise pour atteindre l'API Infisical Hub (requise à partir de la v5+). Valeur par défaut : http://localhost:8080. À remplacer lors de l'exécution de Hub en tant que service Cloud Run séparé. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin de socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Sert de filet de sécurité — les images dépassant ce nombre peuvent être supprimées par d'autres politiques de nettoyage, mais ne sont pas supprimées de manière indépendante. S'applique uniquement au référentiel créé de manière intégrée (inline) et est limité aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention. (par ex., 7) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `delete_untagged_images` | `true` | Oui | Lorsque le paramètre est défini sur true, supprime automatiquement les images de conteneur sans tag (couches orphelines et artefacts de build intermédiaires) du référentiel Artifact Registry créé de manière intégrée (inline). N'affecte que les images associées au nom de l'application de ce déploiement — les autres images du même référentiel ne sont pas modifiées. (par ex., true) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée. Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : la définition sur 7 jours a laissé la politique du référentiel à 30 jours (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées du référentiel Artifact Registry créé de manière intégrée (inline). Les images comprises dans la limite max_images_to_retain sont toujours conservées, quel que soit leur âge. N'affecte que les images associées au nom de l'application de ce déploiement — les autres images du même référentiel ne sont pas modifiées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (par ex., 30) Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée. Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : la définition sur 7 jours a laissé la politique du référentiel à 30 jours (valeur de Services_GCP). |
| `smtp_host` | `"smtp.gmail.com"` | Oui | Nom d'hôte du serveur SMTP utilisé pour les e-mails sortants (par ex., 'smtp.gmail.com', 'smtp.sendgrid.net', 'smtp.mailgun.org'). Active les notifications par e-mail, les invitations d'utilisateurs et les alertes de réponse aux sondages ; une valeur non vide provisionne également le secret smtp-password et injecte les variables d'environnement SMTP_*. Définissez sur "" pour désactiver entièrement la fonctionnalité de messagerie. |
| `smtp_port` | `587` | Oui | Port TCP du serveur SMTP. Utilisez 587 pour STARTTLS (recommandé) ou 465 pour TLS implicite. Utilisé uniquement lorsque smtp_host est défini. |
| `smtp_user` | `""` | Oui | Nom d'utilisateur pour l'authentification SMTP. Souvent identique à l'adresse e-mail de l'expéditeur. Utilisé uniquement lorsque smtp_host est défini. |
| `smtp_password` | `""` | Oui | Mot de passe pour l'authentification SMTP. S'il est laissé vide, une valeur aléatoire générée automatiquement est stockée dans Secret Manager. Fournissez une valeur explicite pour utiliser des identifiants SMTP existants (par ex., une clé API ou un mot de passe d'application). Traité comme sensible. |
| `smtp_secure_enabled` | `false` | Oui | Active le protocole TLS implicite sur la connexion SMTP. Définissez sur true lorsque smtp_port est 465. Laissez sur false pour le port 587 (STARTTLS est négocié automatiquement). |
| `mail_from` | `""` | Oui | Adresse e-mail de l'expéditeur affichée dans tous les e-mails sortants d'Infisical (par ex., 'noreply@surveys.example.com'). Utilisé uniquement lorsque smtp_host est défini. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par ex. une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont le port de démarrage TCP (startup_tcp_port) est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par ex. pour le répertoire de données d'une base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous forme de `<NAME>_URL` (ou `output_env_var_name`). L'accès (ingress) par défaut est strictement interne. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données porte toujours le nom de `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur porte toujours le nom de `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom explicite pour l'interface de la plateforme et les tableaux de bord. |
| `backup_file` | `"backup.sql"` | **No** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur/mémoire (optionnel `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à emprunter (impersonate) lors de l'appel d'API GCP depuis des scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Requis pour les déploiements inter-projets où le runner Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants du runner. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'interrompre l'opération. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, afin qu'un job bloqué fasse échouer rapidement l'apply au lieu de rester suspendu jusqu'à l'expiration du délai maximal externe du build. Définissez-le au moins sur le produit du temps de tâche du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secret Secret Manager pour lesquels la charge de travail SA (compte de service) a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) en cas d'appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement d'App_CloudRun en mode autonome n'a aucun effet. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche de texte par trigramme), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement d'App_CloudRun en mode autonome n'a aucun effet. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (inline) (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle (foundation) `Services_GCP`, ce lab ne le modifie donc pas. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et d'isolation | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Infisical avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et passage à l'échelle | Dimensionner le processeur et la mémoire, supprimer les démarrages à froid, épingler la version d'Infisical construite et répartir le trafic entre les révisions |
| Lab 5 — Ingrès, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et comprendre pourquoi l'authentification Google devant une API de secrets pertinence ses clients machine |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et depuis Secret Manager, trouver où réside la clé de chiffrement et observer le déplacement d'une variable nommée d'après un identifiant vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande et comprendre pourquoi une restauration nécessite également la clé de chiffrement |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Disposer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor et CDN | Placer un équilibreur de charge HTTPS global, le WAF Cloud Armor et un CDN devant le service, et observer le blocage d'une sonde XSS |
| Lab 11 — Stockage, système de fichiers et registre d'images | Créer un bucket GCS versionné, le monter avec GCS Fuse et prouver que les écritures effectuées à travers le point de montage atterrissent dans le bucket |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de l'application, ajouter des alias de variables d'environnement pour ceux-ci et exécuter une rotation automatique de mot de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job après les jobs intégrés `db-init` et `admin-bootstrap`, et planifier un job qui vérifie l'état d'Infisical |
| Lab 14 — Observabilité et santé | Lire la sonde de démarrage TCP d'Infisical et la sonde de vivacité désactivée, créer un test de disponibilité et une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir quelles variables Redis atteignent Infisical et pourquoi `redis_auth` nécessite `redis_host` sur ce module |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activer la journalisation d'audit détaillée et tenter de créer un périmètre VPC-SC en vérifiant s'il a réellement été créé |
