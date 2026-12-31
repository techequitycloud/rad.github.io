---
title: "Keycloak on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Keycloak sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---
<!-- translated-from: docs/labs/Keycloak_CloudRun.md @ ce7fdd13 sha256:d284e5608a6b -->

# Keycloak on Cloud Run — Guide de lab {#keycloak-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Keycloak_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** chemin principal (tâches 1 à 2) environ 35 à 50 minutes, dont une grande partie passée à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 7 à 8 heures.

Keycloak est un serveur de gestion des identités et des accès open source : authentification unique (SSO), OpenID Connect et SAML pour vos propres applications, avec des utilisateurs, des royaumes (realms) et des clients gérés dans une console d'administration. Le module **Keycloak on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) à l'écoute sur le port 8080, adossé à une base de données PostgreSQL 15 sur Cloud SQL. Il s'agit d'un wrapper léger : les éléments spécifiques à Keycloak proviennent de la configuration partagée de l'application Keycloak — une image personnalisée construite dans Cloud Build à partir de `quay.io/keycloak/keycloak:<application_version>` (par défaut `26.8.4`) qui exécute `kc.sh build` puis démarre avec `kc.sh start --optimized`, un script de démarrage qui mappe les variables `DB_*` de la plateforme sur les paramètres `KC_DB_*` de Keycloak et définit `KC_HOSTNAME` sur l'URL propre du service, le secret du mot de passe administrateur de bootstrap, ainsi que le job `db-init` qui crée le rôle et la base de données. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun. Keycloak conserve tout son état (royaumes, clients, utilisateurs, sessions qu'il persiste) dans PostgreSQL ; le module ne crée pour lui aucun bucket d'application ni aucun système de fichiers partagé.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités d'identité de Keycloak. Il s'agit de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion à la console d'administration en tant qu'administrateur de bootstrap. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Keycloak avec les valeurs par défaut, se connecter à la console d'administration en tant qu'administrateur de bootstrap et identifier chaque ressource créée | 35–50 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Keycloak sous son propre compte de service afin qu'aucune autre application ne puisse lire son mot de passe administrateur ou de base de données | 20–25 min | Non | Clôture (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur/la mémoire de la JVM, supprimer le démarrage à froid (cold start) lent de Keycloak et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et ajouter une authentification Google devant la console d'administration de Keycloak | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée selon un identifiant de secret vers Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial et un WAF devant Keycloak sur un domaine nip.io ou personnalisé, et déplacer son URL d'émetteur (issuer) en conséquence | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse, et prouver qu'un fichier qui y est écrit survit à une nouvelle révision | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Identifier la base de données et les identifiants de l'application, leur ajouter des alias de variables d'environnement et exécuter de bout en bout une rotation automatique des mots de passe | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job après le job intégré `db-init`, et ajouter un job planifié qui vérifie le document de découverte de Keycloak | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de démarrage TCP et de vivacité HTTP de Keycloak, créer un test de disponibilité (uptime check) et une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Découvrir quelles variables Redis le module injecterait et pourquoi Keycloak les ignore | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Keycloak depuis la plateforme RAD, vous connecter en tant qu'administrateur de bootstrap, remplacer ce compte par un compte permanent et localiser chaque ressource provisionnée par le module.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres — y compris l'ensemble des éléments des labs de fonctionnalités — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET`, `ADMIN_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les saisies selon le nom du lab, puis validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms des champs correspondent aux noms des variables.
- **Update-safe vs not.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié : c'est le mécanisme de protection qui fonctionne.
- **One lab at a time.** Appliquez, vérifiez, puis effectuez un **Revert** (Rétablir) avant de commencer le lab suivant, sauf si un lab indique qu'un autre s'appuie sur lui. Une liste transmise (jobs, buckets, volumes) remplace celle du formulaire ; pensez donc à répéter vos propres saisies précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez le même nom à une nouvelle entrée.
- **Verify by reading the deployed object back.** Un apply réussi (vert) prouve seulement que Terraform est arrivé au bout. Chaque étape de *Vérification* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués sans erreur mais n'avaient eu aucun effet ; la relecture est le seul indicateur fiable.
- **Group 0 variables are never shown on the form** — elles sont définies par la plateforme ou par un module conteneur. Consultez l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Keycloak (Cloud Run)** dans la liste **Platform Modules** (Modules de la plateforme), et choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'**Conversational Assistant** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (Déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous fournissez, terminez-la et cliquez sur **Confirm** (Confirmer)). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image Keycloak dans Cloud Build (`kc.sh build` y intègre la
   prise en charge de PostgreSQL ainsi que les points de terminaison de santé et de métriques), crée
   les secrets du mot de passe de la base de données et du mot de passe de l'administrateur de bootstrap,
   exécute le job `db-init` (qui crée le rôle et la base de données PostgreSQL en
   effectuant jusqu'à trois tentatives), puis démarre le service. Lors de son premier démarrage,
   Keycloak crée son schéma et le realm `master`, et crée l'administrateur de bootstrap
   `admin` à partir de `KC_BOOTSTRAP_ADMIN_USERNAME` et `KC_BOOTSTRAP_ADMIN_PASSWORD`. Les premiers
   déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la construction de l'image
   représentent la majeure partie du temps ; ces deux étapes sont ignorées lorsque `Services_GCP`
   fournit déjà la base de données et que l'image est en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~keycloak" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~keycloak-admin-password" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   echo "Admin secret: $ADMIN_SECRET"; echo "SQL instance: $SQL_INSTANCE"
   ```

Le socle avec les valeurs par défaut : 2 vCPU / 2 GiB, passage à l'échelle zéro (`min_instance_count = 0`),
jusqu'à trois instances (`max_instance_count = 3`), facturation du processeur basée sur les requêtes (ce module conteneur
n'expose pas `cpu_always_allocated`, la valeur par défaut du socle `false` s'applique donc),
une sonde de démarrage TCP sur le port 8080 avec une tolérance d'environ cinq minutes et demie,
une sonde de vivacité HTTP sur `/`, aucun socket Cloud SQL (`enable_cloudsql_volume = false`,
de sorte que Keycloak accède à la base de données via l'IP privée de l'instance), aucun partage NFS,
aucun Redis, et uniquement le bucket de sauvegardes du socle `gcs-$SERVICE-backups`.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. (par ex., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex. prod, dev, t1) — la limite est fixée par la contrainte de GCP sur la longueur maximale de l'ID de compte de service (30 caractères). |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Keycloak est opérationnel **et** qu'il lit sa base de données. Le document de découverte OpenID du realm intégré `master` est public, et Keycloak ne peut le servir qu'après avoir chargé le realm depuis PostgreSQL. Prévoyez une à deux minutes pour un démarrage à froid de la JVM si le service a été ramené à l'échelle zéro :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" \
     "$SERVICE_URL/realms/master/.well-known/openid-configuration"        # expect 200
   curl -s "$SERVICE_URL/realms/master/.well-known/openid-configuration" \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['issuer'])"
   ```

   Les points de terminaison `/health` de Keycloak se trouvent sur le port de gestion 9000,
   que Cloud Run n'expose pas. Une erreur 404 sur `$SERVICE_URL/health/ready` est donc normale et ne constitue pas
   un dysfonctionnement.

2. Vérifiez le nom d'hôte attribué à Keycloak. Le paramètre `issuer` affiché
   est `https://<service>-<project-number>.<region>.run.app/realms/master` : le script de démarrage définit `KC_HOSTNAME` à partir
   de la valeur `CLOUDRUN_SERVICE_URL` du socle, qui correspond à la même adresse que le module publie
   en tant que sortie `service_url`. Sa forme peut différer de `$SERVICE_URL`
   (Cloud Run attribue deux adresses à chaque service) ; les deux permettent d'accéder au service,
   et l'émetteur (issuer) reste identique quelle que soit l'adresse appelée. **Enregistrez les clients
   OIDC auprès de l'émetteur, et non auprès de `$SERVICE_URL`.** Le journal de démarrage
   affiche la correspondance complète :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"KC_\"" \
     --project="$PROJECT" --limit=20 --format="value(textPayload)"
   ```

   Attendez-vous à voir `KC_DB_URL : jdbc:postgresql://<private-ip>:5432/<database>`, un préfixe de locataire
   `KC_DB_USERNAME` (et non `keycloak`), `KC_DB_PASSWORD : <set>` **sans valeur après lui**,
   ainsi que `Set KC_HOSTNAME=https://… (from CLOUDRUN_SERVICE_URL)`.

3. Connectez-vous en tant qu'administrateur de bootstrap. Ouvrez `$SERVICE_URL/admin` et connectez-vous
   en tant que **`admin`** avec le mot de passe récupéré dans Secret Manager :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Le nom d'utilisateur est figé par le module (`KC_BOOTSTRAP_ADMIN_USERNAME = admin`) et ne figure pas
   dans le formulaire. Keycloak crée ce compte uniquement lors du premier démarrage face à une base de données vide.

4. **Remplacez immédiatement l'administrateur de bootstrap.** Keycloak le qualifie de temporaire. Dans le
   realm `master`, créez un administrateur permanent (**Users → Add user**, définissez un mot de passe,
   puis **Role mapping → Assign role → admin**), connectez-vous avec cet utilisateur, puis supprimez ou
   désactivez `admin`. Modifier le secret par la suite n'a aucun effet sur un compte existant :
   les variables de bootstrap ne sont lues que lorsque le realm ne possède aucun administrateur.

5. Examinez les autres éléments créés par le socle :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~keycloak" --format="value(name)"
   # the DB password and secret-<tenant><hash>-keycloak-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   # only gcs-$SERVICE-backups
   ```

*Santé de l'application et preuve de première exécution : enregistrement de test du module 2026-09-14, test antérieur (document de découverte, émetteur correspondant et jeton de type password-grant sur Cloud Run). La connexion à la console d'administration des étapes 3 à 4 n'a pas été automatisée dans cet enregistrement.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Keycloak avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des labels · faire passer l'identité d'exécution à un compte de service dédié · découvrir comment fonctionne la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire (Owner) de projet ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs ayant reçu un accès IAM et ajoutés en tant que destinataires des alertes de surveillance (monitoring). (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes (labels) sous forme de clés-valeurs appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "analytics" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application avec SON PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et traits d'union) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des données non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer de compte sur un déploiement en cours peut perturber une application qui dépendait des accès au niveau du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (deny policy) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd ses accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources protégées de cette application lorsque fence_enabled est activé : la personne qui la déploie et les administrateurs d'urgence (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "identity" } # lowercase keys/values
dedicated_service_account_id = "keycloak-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: keycloak-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~keycloak-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Keycloak still works under the new identity (both secrets and the database reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/realms/master/.well-known/openid-configuration"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de toutes les applications du tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`. Pour un fournisseur d'identité, cela importe plus que d'habitude : le compte partagé peut lire le mot de passe administrateur d'initialisation de Keycloak.
- **Barrière (parcours en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan (plan) commence par sonder les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'opération échoue au moment du plan** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principals sauf le compte dédié et `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération pendant une période creuse. Vider ce champ replace Keycloak sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; ce n'est pas le cas du compte partagé du tenant.
- `support_users` sont de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant en tant que compte partagé ; le compte dédié est supprimé par l'apply.

---


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de Keycloak, et suivre le passage à une nouvelle image et à une nouvelle révision suite à une mise à niveau de version.

**Vous allez :** définir un nom d'affichage et une description · faire passer `application_version` à une autre version de Keycloak et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"keycloak"` | **No** | Identifiant interne de l'application. Utilisé comme nom de service Cloud Run et préfixe de ressource. Doit être en minuscules. (ex. : 'keycloak') |
| `display_name` | `"Keycloak SSO"` | Yes | Nom lisible par l'homme pour l'application. Affiché dans la console Cloud Run et les tableaux de bord de surveillance (monitoring). (ex. : 'Keycloak SSO') |
| `description` | voir `variables.tf` | Yes | Brève description de l'objet de l'application. (ex. : 'Keycloak Identity and Access Management') |
| `application_version` | `"26.8.4"` | Yes | Tag de l'image Keycloak appliqué à l'image de conteneur. Incrémentez-le pour déclencher un nouveau build. (ex. : '26.8.4') |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `quay.io/keycloak/keycloak` à partir duquel l'image est construite (l'argument de build `APP_VERSION` du Dockerfile du module, par défaut `26.8.4`).
- `display_name` est transmis au socle en tant que nom d'affichage de l'application, et `description` est fusionné dans la configuration de Keycloak en tant que description du service et constitue également la description du job `db-init`. Ce module les appelle `display_name` et `description` ; les noms propres du socle, `application_display_name` et `application_description`, sont également déclarés ici mais ne sont jamais transmis (voir l'Annexe).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Keycloak SSO (lab)"                   # free text, safe to change any time
description         = "Keycloak lab walkthrough"
application_version = "<a newer 26.x tag of quay.io/keycloak/keycloak>"   # was 26.8.4
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** (update) avec le mode avancé. Le changement de version exécute Cloud Build (quelques minutes : `kc.sh build` s'exécute pendant le build) et crée une nouvelle révision ; lors de son premier démarrage, Keycloak migre le schéma de base de données vers la nouvelle version. Les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
```

Attendez-vous à une nouvelle référence d'image (ou un nouveau résumé/digest) et à une nouvelle révision à 100 %. Le document de découverte renvoie toujours 200 et vos realms, clients et utilisateurs sont toujours présents : ils résident dans Cloud SQL, et non dans la révision.

#### Pour aller plus loin {#explore-further-1}

- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version. L'enregistrement de test de ce module a également connu le piège inverse : une reconstruction forcée d'un tag **inchangé** a poussé une nouvelle image mais le service a continué à servir l'ancienne révision, car Terraform transmet le tag et Cloud Run l'avait déjà résolu vers l'ancien digest. Lisez le digest à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`) plutôt que de faire confiance au tag.

#### Points de vigilance {#watch-out-for-1}

- **Ne déplacez jamais `application_version` vers une version antérieure.** Keycloak migre son schéma vers l'avant au démarrage et ne le rétrograde pas. Effectuez une sauvegarde (Lab 7) avant toute modification de version.
- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service, une base de données et des secrets totalement nouveaux — un Keycloak vide avec un nouveau mot de passe d'initialisation — et rend les anciens obsolètes (orphans).
- `application_name` plus `tenant_id` doivent respecter la limite de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `display_name = "Keycloak SSO"` et la description par défaut. Laissez `application_version` sur la version la plus récente : revenir à `26.8.4` lancerait un ancien Keycloak sur un schéma plus récent.

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement la JVM de Keycloak, supprimer son démarrage à froid lent et déployer en toute sécurité grâce au découpage du trafic.

**Vous allez :** modifier le CPU et la mémoire · maintenir une instance active · étiqueter et répartir le trafic entre révisions · voir ce que fait `allow_insecure_http_admin` sur Cloud Run.
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance à 2 vCPU / 2 GiB active en permanence, et une instance minimale est facturée lorsqu'elle est inactive (au tarif d'inactivité inférieur de Cloud Run avec un CPU basé sur les requêtes) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Contrôle si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `container_image_source` | `"custom"` | Oui | Détermine la provenance de l'image de conteneur. Utilisez 'custom' (par défaut) pour compiler à partir du Dockerfile du module, ou '' pour déployer directement l'image officielle. |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Keycloak par défaut. (ex. : 'us-docker.pkg.dev/my-project/my-repo/keycloak:26.8.4') |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Keycloak (JVM) nécessite au moins 1 vCPU ; 2 vCPU sont recommandés pour la production. (ex. : '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Keycloak nécessite au moins 1 Gi pour la JVM ; 2 Gi sont recommandés pour la production. (ex. : '2Gi') |
| `container_port` | `8080` | Oui | Port TCP sur lequel l'écouteur HTTP de Keycloak se lie. Par défaut : 8080. Remarque : la santé et les métriques sont servies sur le port de gestion séparé 9000, la plateforme sonde donc Keycloak via TCP sur ce port. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en vie à tout moment. Définissez sur 0 pour activer la mise à l'échelle à zéro (les instances s'arrêtent lorsqu'elles sont inactives, réduisant les coûts). Remarque : les démarrages à froid de la JVM Keycloak pouvant prendre 60 à 120 secondes, définissez sur 1 ou plus pour éliminer les démarrages à froid en production. (ex. : 0, 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le CPU entre les requêtes (facturation basée sur l'instance). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs temporisés. Par défaut `false` : CPU uniquement lorsqu'une requête est servie, ce qui coûte moins cher. |
| `max_instance_count` | `3` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coût et évite une mise à l'échelle incontrôlée. Doit être supérieur ou égal à min_instance_count. (ex. : 1, 3) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Oui | Délai d'attente maximal des requêtes en secondes. Plage valide : 0 à 3600. (ex. : 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour des connexions par socket Unix sécurisées à Cloud SQL PostgreSQL. Requin lorsque Keycloak se connecte via un chemin de socket. |
| `allow_insecure_http_admin` | `false` | Oui | Assouplit la politique sslRequired du realm maître de Keycloak à NONE pour que la console d'administration fonctionne lorsqu'elle est servie sur du HTTP en clair sans proxy de terminasion TLS en amont. Cloud Run termine toujours le TLS en périphérie, cela n'a donc normalement aucun effet ici — conservé par parité avec Keycloak_GKE et comme solution de repli si la détection automatique de KC_HOSTNAME échoue. Laissez à false pour tout déploiement accessible depuis des réseaux non approuvés. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour les environnements de production. |
| `traffic_split` | `[]` | Oui | Définit l'attribution du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. Laissez vide pour envoyer tout trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. |

**`allow_insecure_http_admin`** (par défaut `false`) fait en sorte que le script de démarrage se connecte avec les identifiants de l'administrateur de bootstrap et définisse le `master` de `sslRequired` realm sur `NONE`, afin que la console d'administration fonctionne sur du HTTP en clair. Sur Cloud Run, chaque requête arrive en HTTPS sur le frontal de Google, qui transmet `X-Forwarded-Proto: https` (le module définit `KC_PROXY_HEADERS = xforwarded`), de sorte que Keycloak voit déjà HTTPS et que ce paramètre n'est pas nécessaire.
Laissez-le à `false` ici ; il existe pour l'équilibreur de charge HTTP en clair de la variante GKE. Notez qu'il cesse également de fonctionner une fois que vous avez remplacé ou désactivé le compte `admin` de bootstrap (Tâche 2), car il se connecte en tant que ce compte.

Il n'y a pas de champ `cpu_always_allocated` sur le formulaire de ce module ; la valeur par défaut du socle (CPU basé sur les requêtes) s'applique. Le travail de requête/réponse de Keycloak n'a pas besoin de CPU entre les requêtes.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
memory_limit        = "3Gi"    # more JVM heap for many realms or sessions (default 2Gi)
min_instance_count  = 1        # no 1–2 minute JVM cold start on the first sign-in after idle
max_instance_count  = 1        # one instance (see Watch out for)
timeout_seconds     = 300
service_labels      = { tier = "identity" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 3Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'true'` (basé sur les requêtes), `timeoutSeconds: 300`, ainsi que votre libellé et votre annotation.
Confirmez ensuite qu'une instance reste active : attendez 20 minutes sans trafic et chronométrez une requête — elle devrait répondre en environ une seconde au lieu de subir un démarrage de JVM d'une à deux minutes.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/realms/master/.well-known/openid-configuration"
```

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-2}

- **Découpage du trafic / canary.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur la précédente, avec un tag stable pour chacune :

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
  chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées qui ne totalisent pas 100, ou une entrée de REVISION sans `revision`, font échouer le plan.
- **Port du conteneur et source de l'image.** `container_port` doit rester sur 8080 (l'écouteur HTTP de Keycloak). `container_image_source = "prebuilt"` déployerait l'image amont sans le script de démarrage du module, de sorte que rien ne mapperait `DB_*` sur `KC_DB_*` ou ne définirait `KC_HOSTNAME` ;
  gardez `custom`. *Code uniquement.*
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour voir la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- Gardez `memory_limit` à 2 GiB ou plus et `cpu_limit` à 1 vCPU ou plus ; les descriptions du module donnent 1 GiB / 1 vCPU comme plancher pour Keycloak et 2 GiB / 2 vCPU comme recommandation.
- **Plus d'une instance n'est pas testée et est probablement risquée pour les connexions.** La valeur par défaut est `max_instance_count = 3`, mais le module ne configure aucune découverte de cluster Keycloak, et les instances Cloud Run ne peuvent pas se trouver entre elles. Keycloak conserve l'état de connexion en cours dans son cache en mémoire, de sorte qu'une connexion dont les requêtes atterrissent sur deux instances différentes peut échouer ou redémarrer. Cela n'a pas été mesuré sur ce module ; jusqu'à ce que ce soit le cas, `max_instance_count = 1` est le choix conservateur.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14 ; revenir à 0 supprime le test de disponibilité.

#### Rétablir {#revert-2}

```hcl
memory_limit        = "2Gi"
min_instance_count  = 0
max_instance_count  = 3        # the module default; keep 1 if you agree with Watch out for
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière crée une révision supplémentaire et permet au service de repasser à l'échelle zéro.

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quelles réseaux peuvent atteindre l'URL `run.app` de Keycloak et exiger une connexion Google avant qu'quiconque n'atteigne la console d'administration de Keycloak.

**Vous allez :** restreindre le trafic entrant (ingress) et observer la 404 distincte · choisir un mode de trafic sortant (egress) · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (OAuth brand)** dans le projet, créé dans la Cloud Console (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'all' pour l'Internet public, 'internal' pour le VPC uniquement. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé à travers le réseau VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification par identité Google avant d'accéder à Keycloak. Recommandé pour les déploiements internes ou destinés aux administrateurs. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels autorisés via IAP. Utilisez le format 'user:email@example.com'. |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP. Utilisez le format 'group:name@example.com'. |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (aucun prérequis externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/realms/master/.well-known/openid-configuration" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que le document de découverte renvoie 200.
*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/admin/"` non authentifié
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion
  Keycloak.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est voulu : activer IAP supprime l'accès public lors du même apply, donc un échec ultérieur laisserait Keycloak inaccessible par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Keycloak (SMTP, fédération d'identités
  vers des fournisseurs externes, LDAP) via Cloud NAT. Vérifiez que le service répond toujours avec 200. Keycloak
  atteint la base de données via l'IP privée dans les deux cas.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission d'invoker manquante ; la propre page 404 de Keycloak =
  mauvais chemin.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le composant `enable_cdn` du Lab 10.
- **IAP devant un fournisseur d'identité bloque ses clients.** IAP couvre l'ensemble du service, de sorte que les navigateurs des utilisateurs de vos applications et les propres appels back-channel des applications (points de terminaison de jeton, userinfo et JWKS) doivent également passer par IAP. Utilisez IAP uniquement pour un Keycloak réservé aux administrateurs, ou restreignez la console d'administration d'une autre manière.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver IAP restaure la liaison d'invoker public.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run. À utiliser pour la configuration de Keycloak telle que le niveau de journalisation, les feature flags ou les paramètres SPI. (ex. &#123; KC_LOG_LEVEL = "INFO", KC_FEATURES = "token-exchange" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable et le nom du secret Secret Manager. (ex. &#123; KC_SPI_TRUSTSTORE_FILE_PASSWORD = "keycloak-truststore-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0 à 300. (ex. 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Définir à null pour désactiver. (ex. '2592000s' pour 30 jours) |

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

**Mise à jour**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets, et une nouvelle révision (~3 min).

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

- **Configurer Keycloak lui-même.** Toute variable `KC_*` est un paramètre Keycloak, par exemple
  `environment_variables = { KC_LOG_LEVEL = "INFO" }`. Vos valeurs sont fusionnées après celles du
  module, de sorte que `KC_HOSTNAME` défini ici l'emporte sur la détection du script de démarrage (le Lab 10 utilise
  ce mécanisme). *Code uniquement.*
- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à une rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en lancer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · restaurer le dump de validation fourni avec le module et vérifier les données créées.
**Durée :** 20 à 30 min · **Coût :** faible (stockage de bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour le job automatisé de sauvegarde de la base de données. Laissez vide pour désactiver. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde. (ex. 7) |
| `enable_backup_import` | `false` | **No** | Déclenche un job unique d'import de base de données lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'import de sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_uri` | `""` | **No** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde : 'sql', 'tar', 'gz', 'tgz', 'tar.gz' ou 'zip'. |

**`backup_uri` n'est pas utilisé.** L'import lit le fichier nommé dans `backup_file` sur le formulaire (par défaut `backup.sql`)
provenant de `gs://gcs-$SERVICE-backups/` ; rien ne prépare ce fichier pour Keycloak, vous devez donc d'abord
importer votre dump sous ce nom (voir *Pour aller plus loin*).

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

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours
(les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime dans `backups/` les archives
de plus de 21 jours et conserve les trois plus récentes), ainsi qu'à un nouveau fichier dump dans le bucket de sauvegardes après
l'export. Ce dump constitue l'intégralité de Keycloak : chaque royaume (realm), client, utilisateur, hachage d'identifiant et clé de signature stockée.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue depuis le code, non exécutée sur ce module).** Une sauvegarde ne s'injecte que dans une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. Un dump provenant d'une version antérieure de Keycloak est migré automatiquement au démarrage suivant ; ce n'est pas le cas pour une version plus récente.
- L'export de royaume propre à Keycloak (`kc.sh export`) est une alternative pour déplacer des royaumes entre
  installations ; le module ne l'exécute pas.

#### Points de vigilance {#watch-out-for-5}

- **Traitez le bucket de sauvegardes comme des données sensibles.** Un dump contient des hachages de mots de passe, des secrets clients et
  les clés de signature privées des royaumes. Quiconque peut lire ce bucket peut usurper l'identité de ce fournisseur
  d'identité (impersonation).
- Activer `enable_backup_import` sans avoir préalablement importé `backup.sql` génère un job d'import
  sans fichier à lire.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```


---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer la fonctionnalité Binary Authorization pour le service, observer ses effets, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances · observer une vérification au moment du plan (plan-time guard) sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40 min et plus (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur (trigger) Cloud Build qui compile et déploie automatiquement lorsqu'un commit est poussé sur GitHub. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger est défini sur true. (ex. 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | Personal Access Token GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré avec des étapes de promotion. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de cette liste entraîne la suppression de la base de données et des buckets correspondants. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique l'exige via des attestations. Cette politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré par ce module mais n'est jamais transmis (Annexe), par conséquent
le mode d'évaluation est celui défini par la politique Binary Authorization existante du projet.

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

*Binary Authorization vérifié sur `App_CloudRun`* ; le pipeline GitHub relève d'une configuration externe et ne fait pas partie de cet enregistrement. Non réexécuté sur ce module.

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

- **Garde-fou (Guard rail).** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : le plan échoue avec un message explicite.
- **Cloud Deploy** *(externe)* : lorsque le déclencheur est opérationnel, configurez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des différents environnements `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que si la politique du projet exige des attestations ; ceci se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, y compris pour les retours arrière (rollbacks).
- Cloud Deploy constitue un **second chemin d'exécution** : chaque environnement possède son propre service, sa propre base de données et ses propres jobs — et donc son propre Keycloak vide doté de son propre administrateur d'initialisation. *Code présent uniquement sur ce module.*
- Le jeton GitHub (token) n'est nécessaire que lors de la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** déposer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts. Le module de Keycloak ne crée aucun bucket d'application, ajoutez-en donc un au préalable avec `storage_buckets = [{ name_suffix = "data" }]` (Lab 11, étape 1) et utilisez `gcs-$SERVICE-data`.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont exécutés. Requis lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. À activer uniquement lorsque les scripts nécessitent des privilèges élevés. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** se trouvent également dans ce groupe. Ils sélectionnent le serveur NFS monté sur `nfs_mount_path` lorsque `enable_nfs = true` : une VM existante par son nom, ou le nom de base pour celle que ce déploiement crée lorsqu'aucune n'est trouvée. Keycloak s'exécute avec `enable_nfs = false`, les deux sont donc inutilisés à moins d'activer NFS (Lab 11).

#### Étape 1 — Configurer {#step-1--configure-7}

Déposez deux scripts où le second dépend du premier, de sorte qu'un ordre incorrect échoue bruyamment. Ils utilisent leur propre table et ne touchent pas aux tables de Keycloak :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-data/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-data"     # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2–3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur racine.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.
- Ne modifiez pas les tables propres de Keycloak de cette manière : les migrations de Keycloak gèrent ce schéma, et les données de realm modifiées à son insu ne se reflètent pas dans ses caches avant un redémarrage.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et effacez le bucket/chemin ; faites un apply. Supprimez les fichiers mis en stage : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---


---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Keycloak derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application web et d'un nom d'hôte avec un certificat géré, et déplacer l'émetteur (issuer) de Keycloak vers ce nom d'hôte.

**Vous allez :** activer Cloud Armor (qui construit l'équilibreur de charge et bascule le trafic d'entrée) · accéder à Keycloak sur un nom d'hôte `nip.io` automatique · y épingler `KC_HOSTNAME` · prouver que les probes XSS et d'injection SQL sont bloquées.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus clair du temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS mondial (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste de noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Lorsque cette option est activée, supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec le socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez à 0 pour désactiver. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec le socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet ici — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 (valeur de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = false                 # see Watch out for
```

Une fois que le premier apply a créé l'adresse (l'étape 3 affiche `LB_HOST`), épinglez le nom d'hôte de Keycloak sur celle-ci lors d'une seconde **Update**, sous peine que Keycloak continue d'émettre des jetons et des redirections pour l'URL `run.app` que Cloud Armor vient de fermer :

```hcl
environment_variables = { KC_HOSTNAME = "https://<LB_HOST>" }   # e.g. https://34-1-2-3.nip.io
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (politique de sécurité, NEG, service backend, carte d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic d'entrée (ingress) sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Keycloak through the load balancer (after the certificate is ACTIVE)
D="realms/master/.well-known/openid-configuration"
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/$D"                                       # 200
curl -s "https://$LB_HOST/$D" | python3 -c "import json,sys; print(json.load(sys.stdin)['issuer'])"  # https://$LB_HOST/realms/master once KC_HOSTNAME is pinned
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/$D?q=%3Cscript%3Ealert(1)%3C/script%3E"    # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/$D?id=1%27%20OR%20%271%27=%271"            # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, les règles incluent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux (rate-based ban), et les deux URL de test renvoient **403**. L'émetteur (issuer) suit `KC_HOSTNAME` : avant de l'épingler, il s'agit toujours de l'adresse `run.app`.

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. La substitution `KC_HOSTNAME` n'a été exécutée sur aucun module (*code uniquement*).

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `sso.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["sso.<your-domain>"]` et `KC_HOSTNAME = "https://sso.<your-domain>"`.
  Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"`
  jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/admin/" | grep -i location`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propage** après l'apply ; les tests (probes) peuvent renvoyer 200 d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- **Modifier l'émetteur rompt les clients existants.** Chaque client OIDC enregistré auprès de l'ancien émetteur rejette les jetons du nouveau, et les URI de redirection enregistrées dans Keycloak doivent utiliser le nouvel hôte. Choisissez le nom d'hôte définitif avant d'enregistrer des clients.
- **Gardez le CDN désactivé pour un fournisseur d'identité.** Les pages et les points de terminaison de jetons de Keycloak sont propres à chaque utilisateur ; les mettre en cache en périphérie (edge) n'apporte aucun avantage et risque de servir la réponse d'un utilisateur à un autre.
- Le test de disponibilité (Lab 14) bascule vers le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor    = false
enable_cdn            = false
admin_ip_ranges       = []
application_domains   = []
environment_variables = {}      # KC_HOSTNAME back to the run.app URL
```

La réversion supprime l'équilibreur de charge, la politique, le certificat et l'IP, et remet l'ingress à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse, et prouver qu'un fichier écrit dans le point de montage survit à une nouvelle révision.

**Vous allez :** ajouter un bucket et un point de montage GCS Fuse · écrire un fichier et forcer une nouvelle révision · le relire.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Généralement non requis pour Keycloak. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers via GCS Fuse. Nécessite l'environnement d'exécution gen2. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle Chiffreur/Déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur. |

**Où Keycloak stocke ses données.** Dans PostgreSQL. La configuration de Keycloak ne crée aucun bucket, aucun volume ni aucun partage NFS (`enable_nfs = false`), et Keycloak lui-même n'écrit rien dans son système de fichiers qui doive persister après un redémarrage. Les buckets et points de montage que vous ajoutez ici sont destinés à votre propre usage, par exemple le bucket de scripts requis par le lab 9, ou un emplacement pour stocker des exports de realm.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # a general bucket (Lab 9 uses it)
  { name_suffix = "media", storage_class = "STANDARD" },      # a bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-data` et `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media
```

**Écriture-redémarrage-lecture.** Écrivez un objet dans le bucket, forcez une nouvelle révision et confirmez que l'objet est toujours présent :

```bash
echo "lab file $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"     # the same text
```

Le point de montage est le bucket, de sorte que le contenu survit à chaque révision. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets à l'aide d'une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- `enable_nfs = true` monte le partage NFS partagé sur `nfs_mount_path`. Keycloak ne l'utilise pas ; il n'a pas été testé sur ce module.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy` a pour valeur par défaut true). Transmettre la liste **la remplace**, veillez donc à redéfinir `data` si le lab 9 en a toujours besoin.
- Ne placez pas l'état interne de Keycloak sur un point de montage GCS Fuse ; il doit résider dans PostgreSQL.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Cela supprime à la fois les buckets et le point de montage supplémentaire ; le bucket de sauvegardes appartient au socle et est conservé.

---


---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver et utiliser l'identité de base de données de l'application, l'exposer sous les noms attendus par une application, et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique des mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Keycloak nécessite PostgreSQL. (ex. : 'POSTGRES_15') |
| `db_name` | `"keycloak"` | Oui | Nom de la base de données PostgreSQL à créer pour Keycloak. (ex. : 'keycloak') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application possède une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `db_user` | `"keycloak"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Keycloak. (ex. : 'keycloak') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsqu'une application possède une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16–64. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toute connexion à la base de données échoue alors jusqu'à ce que le job de création de la base de données soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même comportement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après une rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run. (ex. : 90) |

**Quels paramètres nomment réellement la base de données.** Le socle nomme la base de données **et** son utilisateur d'après le service : `$SERVICE` avec les tirets convertis en underscores, injecté sous les noms `DB_NAME` et `DB_USER`. `db_name` et `db_user` (par défaut `keycloak`) sont transmis à la configuration de Keycloak, mais le socle ne les lit jamais ; par conséquent, les modifier ne crée rien et ne renomme rien. Le script de démarrage utilise les valeurs injectées `DB_NAME` et `DB_USER` pour construire `KC_DB_URL` et `KC_DB_USERNAME` ; `keycloak` ne sert que de solution de repli si celles-ci sont absentes. Keycloak se connecte via TCP à l'adresse IP privée de l'instance (le pilote JDBC PostgreSQL fourni ne peut pas utiliser de socket Unix), et le pilote négocie lui-même le TLS avec l'instance.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
db_host_env_var_name           = "MYAPP_DB_HOST"
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

Seuls ces quatre alias sont transmis par ce wrapper. `db_password_env_var_name` et `service_url_env_var_name` sont déclarés mais n'ont aucun effet ici : le wrapper transmet toujours `DB_PASSWORD` comme variable de mot de passe, et ne transmet jamais l'alias d'URL de service (Annexe).

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute les alias (nouvelle révision) ainsi que le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Alias vérifiés sur `App_CloudRun`* ; *rotation vérifiée sur `Odoo_CloudRun`*. Aucun des deux n'a été réexécuté sur ce module.

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|MYAPP_"
```

Attendez-vous à ce que `MYAPP_DB_HOST` soit égal à `DB_IP` (l'adresse IP privée) et que `MYAPP_DB_NAME` / `MYAPP_DB_USER` soient égaux à `DB_NAME` / `DB_USER` préfixés par le locataire (tenant). Keycloak ignore les alias ; ils sont destinés à d'autres logiciels que vous pourriez exécuter dans le conteneur.

À présent, effectuez une rotation complète du mot de passe :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à voir `=== Rotation complete. New=… Old=… ===` et une nouvelle version `ENABLED`, l'ancienne version `DISABLED` étant conservée (pour le retour arrière). Keycloak lit `KC_DB_PASSWORD` une seule fois au démarrage et maintient un pool de connexions ouvert, de sorte que l'instance en cours d'exécution continue de fonctionner jusqu'à ce qu'elle soit remplacée. Prouvez qu'une **nouvelle** instance utilise le mot de passe mis à jour : appliquez une **Mise à jour** avec une modification inoffensive (par ex. `environment_variables = { ROTATION_CHECK = "1" }`) et demandez à nouveau le document de découverte ; celui-ci doit toujours renvoyer 200, ce qui nécessite la lecture du realm `master` depuis la base de données. Le journal de référence indique que la rotation a précisément nécessité ce redémarrage pour atteindre l'application.

La rotation s'exécute également selon son propre calendrier : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé.
- `database_type` propose `NONE` ; ne l'utilisez pas. Keycloak ne peut pas démarrer sans PostgreSQL, et le plan nécessite également `enable_cloudsql_volume = false` avec celui-ci.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données contient toujours l'ancien mot de passe. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type` sur un déploiement en cours d'exécution.** L'image de Keycloak est conçue pour PostgreSQL (`kc.sh build` avec `KC_DB=postgres`), et un nouveau moteur correspond à une base de données vide.
- `enable_cloudsql_volume = true` (Groupe 4) est sûr mais n'apporte aucun avantage : le script de démarrage détecte le chemin du socket et se replie de toute façon sur l'adresse IP privée pour JDBC, tandis que `db-init` utilise le socket.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à une nouvelle tentative de psql sans SSL, et non à une défaillance TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Remettez les quatre champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de service de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---


---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrents autour de Keycloak sans perdre le
> job essentiel `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job nocturne qui
vérifie le document de découverte de Keycloak · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. Laissez vide pour utiliser le job db-init par défaut. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées sous forme de jobs Cloud Run déclenchés par Cloud Scheduler. |

**Le job par défaut du module.** Avec `initialization_jobs` vide, la configuration de Keycloak fournit
un job, `db-init` : image `postgres:15-alpine`, script `scripts/db-init.sh` issu de la configuration
de l'application Keycloak, `execute_on_apply = true`, jusqu'à trois nouvelles tentatives. Il crée le rôle
et la base de données s'ils sont absents (ou réinitialise le mot de passe du rôle au secret actuel s'il existe),
transfère la propriété et accorde les privilèges sur le schéma. Il est idempotent, il s'exécute donc sans risque à chaque apply.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Print a marker after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "oidc-check", schedule = "17 3 * * *", image = "curlimages/curl:8.8.0"
  command = ["/bin/sh", "-c"]
  args = ["curl -sf https://<service-host>/realms/master/.well-known/openid-configuration > /dev/null && echo discovery-ok"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Collez l'hôte provenant de `issuer` que vous avez affiché à la tâche 2 à la place de `<service-host>`, afin que la vérification
appelle exactement l'adresse utilisée par vos clients OIDC.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-oidc-check` et le déclencheur du planificateur, et exécute la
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

gcloud scheduler jobs describe "$SERVICE-oidc-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-oidc-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-oidc-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # discovery-ok
```

Attendu : les deux jobs d'initialisation ont réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
planificateur est `ENABLED` avec votre expression cron, et l'exécution manuelle enregistre `discovery-ok`.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Lisez le log `db-init` : il affiche `Role … already exists — password updated.` à chaque nouvel apply.

#### Points de vigilance {#watch-out-for-11}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en même temps** que le job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- `script_path` est relatif au répertoire du module, comme indiqué.
- Les jobs d'initialisation contournent le point d'entrée (entrypoint) du conteneur Keycloak ; ce sont des conteneurs standard avec votre commande.
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le paramètre par défaut du module revient ; vos jobs et le déclencheur sont supprimés.

---


---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de Keycloak, configurer un test de disponibilité (uptime check) qui vous alerte, et ajouter votre
> propre alerte sur métrique.

**Vous allez :** inspecter les sondes en direct · créer un test de disponibilité sur le document de découverte · ajouter une alerte
sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Cloud Run. Keycloak sert /health sur le port de gestion 9000 (et non 8080), utilisez donc une vérification TCP sur le port du conteneur (8080) avec un seuil d'échec généreux pour le démarrage de la JVM. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run. TCP sur le port du conteneur (8080) ; /health/ready se trouve sur le port de gestion 9000. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Cloud Monitoring. Keycloak sert une page d'accueil publique sur '/'. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Ce que sont réellement les sondes.** Keycloak sert ses endpoints de santé sur le port de gestion 9000,
que Cloud Run ne route pas, de sorte que le module sonde plutôt le port HTTP 8080 :

- `startup_probe` : **TCP** sur 8080, première vérification après 30 s, toutes les 10 s, 30 échecs autorisés —
  environ cinq minutes et demie pour que la JVM démarre et, lors du premier démarrage, crée le schéma.
- `liveness_probe` : **HTTP `GET /`** sur 8080 toutes les 30 s après 60 s. La description de la variable
  indique "TCP", mais la valeur par défaut est HTTP sur `/` ; Keycloak répond par `/` avec une redirection vers la console
  d'administration, que la sonde accepte.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/realms/master/.well-known/openid-configuration", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "keycloak-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "TCP", path = ""
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
```

La modification de la vivacité fait correspondre la sonde à sa description ; elle est facultative.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte en cas d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`* pour le test de disponibilité et la règle d'alerte, et sur `App_CloudRun` pour les champs de la sonde ; non réexécuté sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité affiche désormais `tcpSocket` sur le port 8080 ; un test de disponibilité
`$SERVICE-uptime-check` sur le chemin de découverte ciblant l'hôte du service (ou le nom d'hôte
du répartiteur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-keycloak-request-volume`. Dans la console,
**Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est délibéré — un
  test ciblant un service passant à zéro instance signale soit qu'il est arrêté pendant son sommeil, soit le maintient actif
  et le facture silencieusement comme toujours actif.
- Modifiez `startup_probe_config` (Annexe) et constatez qu'aucun changement n'apparaît sur la révision : les champs de la sonde en direct de ce
  module sont `startup_probe` et `liveness_probe`.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/health` ou `/healthz` : les endpoints de santé de Keycloak sont sur le
  port non exposé 9000, et le frontal de Cloud Run répond lui-même par `/healthz`, de sorte que le test
  échouerait indéfiniment alors que le service est en bonne santé.
- Ne raccourcissez pas le délai de la sonde de démarrage : une JVM froide et la création d'un schéma au premier démarrage nécessitent
  plusieurs minutes, et une révision dont la sonde de démarrage ne réussit jamais ne reçoit aucun trafic.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---


---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module transmet à l'application concernant Redis et comment l'ajout d'un mot de passe modifie ce comportement.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active la configuration Redis en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Keycloak ne nécessite pas Redis ; laissez cette valeur à false sauf si un plugin ou une configuration personnalisée en a besoin. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis injecté sous le nom REDIS_HOST. Utilisé uniquement lorsque enable_redis est à true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis injecté sous le nom REDIS_PORT. Utilisé uniquement lorsque enable_redis est à true. (ex. : '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. Utilisé uniquement lorsque enable_redis est à true. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même avec le mot de passe intégré. |

**Keycloak n'utilise pas Redis.** Il met ses données en cache dans son instance Infinispan intégrée et ne lit aucune des
variables `REDIS_*`. Ce lab montre donc uniquement ce que le socle injecterait ; laissez
`enable_redis = false` tel quel dans le cadre d'une utilisation normale. Avec `enable_redis = true` et sans `redis_host`, le
socle pointe `REDIS_HOST` vers le serveur NFS partagé, un serveur NFS accessible doit donc exister.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| set | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS accessible : le plan échoue, car il n'y a aucun hôte de repli.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit uniquement `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire elle-même l'URL à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur mais ne le modifient pas. Des valeurs incorrectes donnent une application incapable de se connecter alors que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

Les variables `REDIS_*` et le secret d'authentification sont supprimés.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a bien été créé.

**Vous allez :** activer les logs d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les logs d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini à true, les violations VPC-SC sont enregistrées dans les logs mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Découvert automatiquement si le champ est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge. |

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

**Update** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*La journalisation d'audit et le chemin d'évitement de VPC-SC ont été vérifiés sur `App_CloudRun`* ; non réexécutés sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides, **même si vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de logs (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle (scale)** en modifiant les entrées du nombre min/max d'instances et en cliquant sur **Update** sur la page de détails du déploiement —
   le module gère la spécification du service (service spec), le dimensionnement relève donc d'une modification de configuration et non d'une modification
   manuelle `gcloud` (une modification manuelle serait écrasée lors du prochain apply). Voir le lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données ne sont plus synchronisés (par exemple après une modification de la longueur du mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également réexécutés à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (lab 7).

7. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée dispose généralement uniquement d'une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveillez les quotas régionaux.** Un service permanent (always-on) monopolise le quota de processeurs virtuels (CPU) Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'Explorateur de journaux (Logs Explorer) :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance (monitoring) est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un `container_port` incorrect ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision de devenir prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — la page 404 de l'application, la page 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou la page 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` suivante correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **L'application a perdu son URL Redis :** définir `redis_auth` retire `REDIS_URL` (Lab 21).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le frontal ; utilisez un chemin desservi par l'application (Lab 14). Aucun test de disponibilité du tout : le service passe à l'échelle zéro.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération d'écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur l'IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 5, 2, 10).
- **Échec de build ou de mise en miroir d'image :** examinez l'historique de Cloud Build pour trouver le journal du build ayant échoué sous Cloud Build → Historique (History).
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière (fence) activée, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est épuisé par les services permanents ; réduisez la voilure des autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône **Corbeille** (**Supprimer** / **Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**, dans la même boîte de dialogue de suppression) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies dans le bucket partent avec le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression (destroy) échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur (serverless) du service — attendez 20 à 30 minutes et relancez la suppression (**Delete**).

---

### Notes propres à Keycloak pour les tâches 3 à 6 {#keycloak-specific-notes-for-tasks-36}

- **Mise à niveau de Keycloak (Upgrading Keycloak).** Déplacez `application_version` vers un tag de version plus récent (Lab 3) ; l'image est reconstruite et Keycloak migre son schéma au premier démarrage de la nouvelle révision. Effectuez d'abord une sauvegarde (Lab 7) : **ne rétrogradez jamais** (never downgrade), la migration est à sens unique.
- **Le résumé de démarrage est votre premier diagnostic.** Chaque démarrage journalise `KC_DB_URL`, `KC_DB_USERNAME`, `KC_DB_PASSWORD : <set>` (jamais la valeur) et `KC_HOSTNAME` (Task 2). Une ligne `Set KC_HOSTNAME` manquante signifie que ni `CLOUDRUN_SERVICE_URL` ni un `KC_HOSTNAME` explicite n'a atteint le conteneur, et l'émetteur (issuer) fluctuera selon l'hôte utilisé par un client.
- **La révision ne devient jamais prête.** La sonde de disponibilité (readiness) dispose d'environ cinq minutes et demie. Un `password authentication failed` dans les journaux signifie que le mot de passe de la base de données et le secret ont divergé (relancez `$SERVICE-db-create`) ; `Connection refused` vers l'IP privée signifie que le trafic sortant (egress) vers les plages privées est bloqué (`vpc_egress_setting`).
- **"HTTPS required" ou redirections vers le mauvais hôte.** Keycloak construit chaque redirection et l'émetteur de jetons (token issuer) à partir de `KC_HOSTNAME`. Après l'avoir placé derrière un équilibreur de charge ou un domaine personnalisé, définissez explicitement `KC_HOSTNAME` (Lab 10). Une erreur 404 sur `$SERVICE_URL/health` n'est pas un défaut : la santé réside sur le port non exposé 9000.
- **Verrouillage hors de la console d'administration.** Le secret du mot de passe d'amorçage n'initialise que le premier administrateur ; le modifier ultérieurement ne change pas le compte. Si tous les administrateurs sont perdus, la propre récupération de Keycloak consiste à démarrer une fois avec un administrateur temporaire (`kc.sh bootstrap-admin`) — ce n'est pas quelque chose que le module exécute pour vous. *Code uniquement.*
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données Keycloak : chaque domaine (realm), client, utilisateur et clé de signature. Les applications qui font confiance à cet émetteur cessent de fonctionner. Effectuez d'abord un export (Lab 7).


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

**Déclarées mais non transmises par ce wrapper.** `main.tf` ne les transmet jamais, donc dans ce module
elles n'ont aucun effet, peu importe ce que dit la ligne : `binauthz_evaluation_mode`, `max_revisions_to_retain`,
`service_url_env_var_name`, `db_password_env_var_name` (le wrapper utilise toujours `DB_PASSWORD`),
`application_display_name` et `application_description` (utilisent `display_name` et `description`),
`container_build_config` et `container_resources` (le build et le processeur/la mémoire proviennent de la
configuration de Keycloak et du Groupe 4), `network_name`, `nfs_volume_name`, `sql_instance_name`,
`sql_instance_base_name`, `application_database_name`, `application_database_user`,
`enable_postgres_extensions`, `postgres_extensions`, `enable_mysql_plugins`, `mysql_plugins`,
`additional_services`, `additional_containers`, `startup_probe_config`, `health_check_config`,
`prereq_subnet_cidr_override`, `job_execution_wait_timeout` et `module_writable_secret_ids`.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Exige que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour permettre un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Entrez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à emprunter (impersonation) lors de l'appel des API GCP depuis des scripts shell. Laissez vide pour utiliser les identifiants du runner. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Définissez sur 0 pour désactiver le nettoyage. Non référencé dans ce module. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `module_writable_secret_ids` | `{}` | Oui | ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide lors du déploiement en mode autonome. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom explicite pour l'interface de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur / mémoire (optionnel `cpu_request`, `mem_request`). |
| `network_name` | `""` | Oui | VPC auquel se rattacher ; vide = découvrir le réseau `Services_GCP`. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu de la découvrir. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (standalone uniquement). |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données porte toujours le nom de `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur porte toujours le nom de `$SERVICE`. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé depuis un module wrapper, et non directement à partir de cette variable. La définition de cette variable lors du déploiement d'App_CloudRun en mode autonome n'a aucun effet sur le déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant de les activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'il est appelé depuis un module wrapper, et non directement à partir de cette variable. La définition de cette variable lors du déploiement d'App_CloudRun en mode autonome n'a aucun effet sur le déploiement. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous forme de `<NAME>_URL` (ou `output_env_var_name`). L'entrée (ingress) par défaut est strictement interne. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont le startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `startup_probe_config` | voir `variables.tf` | Oui | Porte d'entrée (gate) avant qu'une instance ne reçoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |
| `health_check_config` | voir `variables.tf` | Oui | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30). |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin de l'exécution d'un job d'initialisation ou de configuration de base de données avant de s'interrompre. Limite les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se figer jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur le produit du délai d'attente de la tâche du job par (max_retries + 1), plus une marge. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Keycloak avec son propre compte de service afin qu'aucune autre application ne puisse lire son mot de passe administrateur ou de base de données |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et passage à l'échelle | Dimensionner le processeur et la mémoire de la JVM, supprimer le démarrage à froid lent de Keycloak et répartir le trafic entre les révisions |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant la console d'administration Keycloak |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer une variable nommée d'après des identifiants être automatiquement déplacée vers Secret Manager, et attribuer des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique associée ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer Keycloak derrière un équilibreur de charge HTTPS mondial et un WAF sur un domaine nip.io ou personnalisé, et faire suivre son URL d'émetteur |
| Lab 11 — Cloud Storage et NFS | Ajouter un bucket et un point de montage GCS Fuse, et prouver qu'un fichier écrit à cet endroit survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de l'application, leur ajouter des alias de variables d'environnement et exécuter de bout en bout une rotation automatique des mots de passe |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job après le job intégré `db-init`, et ajouter un job planifié qui vérifie le document de découverte de Keycloak |
| Lab 14 — Observabilité et santé | Consulter les sondes de démarrage TCP et de vivacité HTTP de Keycloak, créer un test de disponibilité et une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir quelles variables Redis le module injecterait, et pourquoi Keycloak les ignore |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activer la journalisation d'audit détaillée, et tenter de configurer un périmètre VPC-SC tout en vérifiant s'il a réellement été créé |
