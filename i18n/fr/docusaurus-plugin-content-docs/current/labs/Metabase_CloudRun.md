---
title: "Metabase sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Metabase sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

# Metabase sur Cloud Run — Guide de lab {#metabase-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Metabase_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (Tâches 1 à 2) environ 35 à 45 minutes, principalement consacrées à l'attente du premier déploiement et au premier démarrage de Metabase ; chaque lab de fonctionnalité 15 à 45 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Metabase est un outil de veille stratégique (Business Intelligence) open source : vous le connectez à vos sources de données, puis vous posez des questions et créez des tableaux de bord dans le navigateur. Le module **Metabase sur Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) à l'écoute sur le port 3000, avec sa **base de données d'application** — où Metabase conserve les utilisateurs, les questions enregistrées, les tableaux de bord et les paramètres — sur Cloud SQL pour PostgreSQL 15. Il s'agit d'une fine surcouche : les éléments spécifiques à Metabase proviennent de la configuration d'application Metabase partagée —

- une image personnalisée construite à partir de `metabase/metabase` (le tag provient de `application_version`,
  par défaut `v0.66.3`) qui ajoute un entrypoint. L'entrypoint fait correspondre les variables `DB_*` de la plateforme aux propres variables `MB_DB_*` de Metabase (uniquement là où vous ne les avez pas définies vous-même), attend la base de données, détermine l'URL publique pour `MB_SITE_URL` et passe le relais au propre script de démarrage de l'image ;
- un job `db-init` qui crée le rôle de base de données et la base de données avant le premier démarrage de Metabase ;
- un job `create-admin` qui crée le premier administrateur avant que le site ne soit public ;
- `/api/health` comme chemin pour les deux sondes.

Metabase crée son propre schéma (migrations Liquibase) lors de son premier démarrage. Le seul secret spécifique à Metabase est le **premier mot de passe généré de `admin@example.com`**, afin qu'aucun visiteur ne puisse faire passer le site par l'assistant de configuration. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Un détail de câblage compte sur Cloud Run. Le socle transmet à l'application le répertoire de **socket** Cloud SQL dans `DB_HOST`, mais Metabase se connecte via JDBC, qui ne peut pas utiliser de socket Unix. L'entrypoint détecte donc le socket et connecte Metabase à l'**IP privée** de l'instance (`DB_IP`) via TCP à la place ; le socket est toujours utilisé par le job `db-init`. Le module ne crée aucun bucket d'application, laisse NFS et Redis désactivés et ne conserve aucun fichier : tout ce que Metabase stocke se trouve dans sa base de données d'application.

Ce lab consiste à exploiter le **module Cloud Run et la plateforme Google Cloud**, et non les fonctionnalités d'analyse de Metabase. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris en vous connectant en tant qu'administrateur. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numérotés par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes : configurer → apply → vérifier → explorer → revenir en arrière (rollback).
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Metabase avec les valeurs par défaut, vous connecter en tant qu'administrateur et trouver chaque ressource créée | 30–40 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Metabase avec son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Cloisonnement (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et retracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur/la mémoire pour la JVM, décider si les abonnements programmés et la synchronisation nécessitent une instance toujours active (always-on), supprimer les démarrages à froid (cold starts) et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de Metabase | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer le déplacement automatique d'une variable nommée avec un identifiant vers Secret Manager, et ajouter des libellés et annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et comprendre ce qu'implique la restauration de la base de données d'application de Metabase | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20–30 min | Non | Créer un bucket et téléverser deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Metabase derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse, et prouver que le travail enregistré de Metabase survit à une nouvelle révision sans stockage de fichiers | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de l'application, ajouter des alias de variables d'environnement pour ceux-ci et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation enchaîné après `db-init`, et un job planifié que vous exécutez à la demande | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes dimensionnées pour la JVM de Metabase, créer un test de disponibilité sur `/api/health` et une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte et comment la définition de `redis_auth` les modifie | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Metabase depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Expliquer comment Metabase accède à sa base de données d'application sur Cloud Run (socket pour le job d'initialisation, IP privée pour Metabase) et lire ce câblage à partir des journaux.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Toutes les autres entrées — y compris tout ce qui concerne les labs de fonctionnalités — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les entrées indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Mise à jour sécurisée ou non.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au moment du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** avant de démarrer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module demeurent, sauf si vous donnez à une entrée le même nom.
- **Vérification par lecture de l'objet déployé.** Un apply réussi prouve seulement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement sans produire aucun effet ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'annexe [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Metabase (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image Metabase dans Cloud Build, crée les secrets du mot de passe de la base de données et du mot de passe administrateur, exécute le job `db-init` (qui crée le rôle et la base de données) ainsi que le job `create-admin`, et démarre le service. Dans le job `create-admin`, Metabase exécute ses migrations de schéma pour la première fois, ce qui prend quelques minutes en plus du propre démarrage de la JVM. Les premiers déploiements prennent généralement **entre 20 et 35 minutes** (la création de Cloud SQL représente la majeure partie du temps lorsque `Services_GCP` ne fournit pas déjà la base de données).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par rapport aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~metabase" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La ligne de base avec les valeurs par défaut : 2 vCPU / 4 GiB, mise à l'échelle à zéro (`min_instance_count = 0`), jusqu'à trois instances, facturation du CPU basée sur les requêtes, une sonde de démarrage (startup probe) HTTP sur `/api/health` qui démarre après 120 secondes et autorise 15 vérifications supplémentaires espacées de 10 secondes, une sonde de vivacité (liveness probe) HTTP sur `/api/health` toutes les 30 secondes, le socket Cloud SQL monté sur `/cloudsql`, aucun NFS, aucun Redis et aucun bucket d'application — uniquement le `gcs-$SERVICE-backups` du socle.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter entre 1 et 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) — la limite est fixée par la limite de 30 caractères des ID de compte de service de GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

`region` n'est **pas sécurisé pour la mise à jour** (not update-safe) : le service, ses jobs et ses ressources de support régionales sont créés dans cette région ; par conséquent, modifier ce paramètre sur un déploiement en cours d'exécution recrée ces ressources au lieu de les déplacer. Choisissez cette valeur une seule fois, lors du premier déploiement. (La ligne de base du 14-09-2026 n'a pas mis en œuvre de changement de région.)

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Metabase est opérationnel. Un démarrage à froid prend une à deux minutes (démarrage de la JVM), réessayez donc si le premier appel expire :

   ```bash
   curl -s "$SERVICE_URL/api/health"          # expect {"status":"ok"}
   ```

   `/api/health` est appelé par les deux sondes ; dans l'enregistrement du 14-09-2026, il a renvoyé `{"status":"ok"}` avec un code HTTP 200.

2. Lisez la manière dont le point d'entrée a connecté Metabase à sa base de données :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 \
     | grep -E "Detected Cloud SQL|JDBC cannot use|Set MB_|MB_DB_"
   ```

   Résultat attendu, comme dans l'enregistrement du 14-09-2026 : `Detected Cloud SQL Unix socket path: /cloudsql/…`, puis `JDBC cannot use Unix sockets — falling back to DB_IP=<private IP> for MB_DB_HOST`, les lignes `Set MB_DB_…` et un récapitulatif de configuration dans lequel le mot de passe apparaît uniquement sous la forme `<redacted>`/`<set>`. La ligne `Set MB_SITE_URL=https://… (the site's own address)` indique l'adresse que Metabase insère dans ses e-mails ; `MB_SITE_URL` dans le lab 6 la remplace. Le nom de la base de données et l'utilisateur correspondent aux noms préfixés par le tenant créés par le socle, et non à `metabase`. L'enregistrement note également que le pilote JDBC de Metabase a négocié le protocole TLS vers l'adresse IP privée sans qu'aucun paramètre TLS ne soit configuré — cela fonctionne, mais aucun élément du module ne l'épingle explicitement.

3. Vérifiez que l'installation est terminée, puis connectez-vous en tant qu'administrateur :

   ```bash
   curl -s "$SERVICE_URL/api/session/properties" | python3 -c \
     "import json,sys; p=json.load(sys.stdin); print('has-user-setup:', p.get('has-user-setup'), '| version:', p.get('version',{}).get('tag'))"
   ```

   Cette commande affiche `has-user-setup: True` ainsi que la version en cours d'exécution : le job `create-admin` a achevé l'installation avant que le service ne devienne public. Les sorties (**Outputs**) du déploiement indiquent `admin_password_secret`, le nom du secret Secret Manager qui contient le premier mot de passe de `admin@example.com` :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que `admin@example.com` avec ce mot de passe. Vous pourrez ensuite modifier le mot de passe et l'adresse e-mail dans Metabase.

4. Enregistrez une question (par exemple, un comptage de lignes dans une table des données d'exemple de Metabase, si votre version le propose) — le lab 11 l'utilise pour prouver que le travail enregistré survit à une nouvelle révision. Observez ensuite ce que la ligne de base a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # the DB and administrator passwords
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # gcs-$SERVICE-backups
   ```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Metabase avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle basée sur IAM Deny et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le seul rôle de propriétaire (Owner) d'un projet ne suffit pas pour l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et ajoutés en tant que destinataires des alertes de surveillance (monitoring). (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes sous forme de paires clé-valeur appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "analytics" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que le réseau, les rôles de client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, afin qu'il ne puisse pas lire les secrets des autres applications et que celles-ci ne puissent pas lire les siens. Utilisez cette option pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer de configuration sur un déploiement en cours d'exécution peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (IAM deny policy) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet à ces ressources. Nécessite dedicated_service_account_id. L'acteur du déploiement a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes pouvant toujours accéder aux ressources isolées de cette application lorsque fence_enabled est activé : la personne qui effectue le déploiement et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "analytics" } # lowercase keys/values
dedicated_service_account_id = "metabase-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et à la création du compte dédié (créé lors de la première utilisation), à des canaux de notification ainsi qu'à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes et à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: metabase-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~metabase-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Metabase still works under the new identity (password secret and database reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de toutes les applications du tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour consulter l'attribution spécifique au secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (procédure pas à pas en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan examine d'abord les autorisations de l'identité effectuant le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'exécution échoue au stade du plan** avec un message indiquant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une politique de refus bloquant tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération pendant une période calme. Vider ce champ replace Metabase sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (le compte est propre à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` correspond à de véritables attributions IAM sur le projet, et pas seulement à des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre la mise à jour d'une version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · identifier le nom qui ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"metabase"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de service Cloud Run et préfixe de ressource. Doit être en minuscules. (ex. : 'metabase') |
| `display_name` | `"Metabase Analytics"` | Oui | Nom convivial (lisible par l'humain) de l'application. Affiché dans la console Cloud Run et les tableaux de bord de surveillance. (ex. : 'Metabase Analytics') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. : 'Metabase Business Intelligence Platform') |
| `application_version` | `"v0.66.3"` | Oui | Balise de version de Metabase appliquée à l'image conteneur. Incrémentez-la pour déclencher un nouveau build. (ex. : 'v0.66.3') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Metabase (lab)"                       # free text, safe to change any time
description         = "Metabase lab walkthrough"
application_version = "<a newer Metabase tag>"               # e.g. v0.66.4 if you run v0.66.3 — forces a new build + revision
```

Sur ce module, les champs de nom sont `display_name` et `description` (ceux du socle `application_display_name`/`application_description` ne figurent pas sur le formulaire) : `display_name` est le nom affiché sur le tableau de bord de surveillance, et `description` est enregistré sur le service Cloud Run. `application_version` est la balise d'image `metabase/metabase` à partir de laquelle le build démarre.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** (update) en mode avancé. Le changement de version lance Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service sur place. Rien n'est détruit. Metabase migre ensuite sa base de données d'application vers la nouvelle version lors du premier démarrage de la révision, ce qui peut prendre plusieurs minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/metabase:<your tag> (or its @sha256 digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The running Metabase reports the new version
curl -s "$SERVICE_URL/api/session/properties" | python3 -c "import json,sys; print(json.load(sys.stdin)['version']['tag'])"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Reconnectez-vous : votre compte administrateur et la question que vous avez enregistrée dans la tâche 2 sont toujours là — ils résident dans la base de données de l'application, qui survit à une nouvelle révision.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` : la balise `latest` est réutilisée, il est donc impossible de deviner ce qui s'exécute à partir de celle-ci. Lisez le **résumé (digest)** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`) et la version à partir de `/api/session/properties`.
- Relancez un apply avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction (rebuild) nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne rétrogradez jamais `application_version`.** Metabase effectue des migrations ascendantes de sa base de données d'application lors des mises à niveau et ne prend pas en charge l'exécution d'une version plus ancienne avec celle-ci ; effectuez une sauvegarde (Lab 7) avant toute mise à niveau. En particulier, un déploiement initialement démarré sur `latest` exécute déjà une version de Metabase nettement plus récente que la valeur par défaut `v0.66.3` du formulaire.
- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; une modification crée un tout nouveau service, une nouvelle base de données, de nouveaux buckets et de nouveaux secrets, tout en abandonnant ou en détruisant les anciens.
- `application_name` plus `tenant_id` doivent respecter la limite de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Une balise qui n'existe pas sur Docker Hub fait échouer le build, et la révision précédente continue de servir le trafic.

#### Rétablir {#revert-1}

Restaurez `display_name = "Metabase Analytics"` et la description par défaut. Laissez `application_version` sur la version vers laquelle vous avez effectué la mise à niveau.

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner la JVM de Metabase, décider si ses tâches planifiées nécessitent une
> instance toujours active (always-on), supprimer les démarrages à froid (cold starts) et déployer en toute
> sécurité grâce au fractionnement du trafic.

**Vous allez :** augmenter le CPU et la mémoire · passer à un CPU toujours alloué et à une instance chaude · étiqueter et
fractionner le trafic entre révisions · voir quels champs d'exécution sont dynamiques (live).
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` avec un CPU toujours alloué facture
une instance en continu (environ 40 $ de plus par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si le service Cloud Run doit être déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `container_image_source` | `"custom"` | Oui | Détermine la source de l'image de conteneur. Utilisez 'custom' (par défaut) pour compiler à partir du Dockerfile du module, ou '' pour déployer directement l'image officielle. |
| `container_image` | `""` | Oui | URI complet de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Metabase par défaut. (ex. : 'us-docker.pkg.dev/my-project/my-repo/metabase:v0.66.3') |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Metabase (JVM) nécessite au moins 1 vCPU ; 2 vCPUs recommandés pour la production. (ex. : '2000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Metabase nécessite au moins 2Gi pour la JVM ; 4Gi recommandés pour la production. (ex. : '4Gi') |
| `cpu_always_allocated` | `false` | Oui | Si défini sur true, le CPU est alloué en tout temps (cpu_idle=false, facturation basée sur l'instance). Défini par défaut sur false : Metabase sert les requêtes à la demande ; définissez sur true si vous dépendez d'abonnements/pulsations planifiés ou de scans périodiques de synchronisation de base de données. |
| `container_port` | `3000` | Oui | Port TCP sur lequel l'application Metabase écoute. Par défaut à 3000. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité en tout temps. Définissez sur 0 pour activer la mise à l'échelle à zéro (les instances s'arrêtent lorsqu'elles sont inactives, ce qui réduit les coûts). Remarque : les démarrages à froid de la JVM Metabase pouvant prendre de 60 à 120 secondes, définissez sur 1 ou plus pour éliminer les démarrages à froid en production. (ex. : 0, 1) |
| `max_instance_count` | `3` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coûts et empêche une mise à l'échelle incontrôlée. Doit être supérieur ou égal à min_instance_count. (ex. : 1, 3) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Oui | Délai d'attente maximal des requêtes en secondes. Augmentez cette valeur pour les requêtes Metabase de longue durée. Plage valide : 0 à 3600. (ex. : 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour des connexions sécurisées par socket Unix à Cloud SQL PostgreSQL. Recommandé lorsque Metabase se connecte via un chemin de socket. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource du service Cloud Run. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués à la ressource du service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour les environnements de production. |
| `traffic_split` | `[]` | Oui | Définit l'attribution du trafic entre les révisions Cloud Run pour les déploiements canary ou blue-green. Laissez vide pour envoyer tout trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU (the default); the JVM wants at least 1
memory_limit         = "6Gi"     # more heap headroom for large query results
cpu_always_allocated = true      # subscriptions, alerts and sync scans run between requests
min_instance_count   = 1         # no 1–2 minute JVM cold starts; scheduled work has an instance
max_instance_count   = 2
timeout_seconds      = 600       # long-running questions
service_labels       = { tier = "bi" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de module socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 6Gi`, `minScale: '1'`, `maxScale: '2'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre libellé et
votre annotation. Confirmez ensuite qu'une instance reste chaude : attendez 20 minutes sans trafic et chronométrez une requête —
elle devrait répondre en moins d'une seconde au lieu de subir un démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"
```

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / canary.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur
  la précédente, avec une étiquette stable pour chacune :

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
  chaque étiquette obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une
  entrée REVISION sans `revision`, invalident le plan.
- **Où s'exécutent les tâches planifiées de Metabase.** Metabase exécute les abonnements aux tableaux de bord, les alertes ainsi
  que ses synchronisations et scans périodiques de bases de données **à l'intérieur du processus du serveur**. Avec `min_instance_count =
  0`, aucune instance n'existe après environ 15 minutes d'inactivité, rien de tout cela ne s'exécute donc tant qu'un utilisateur n'ouvre pas
  Metabase ; `cpu_always_allocated` à lui seul ne peut pas résoudre ce problème. Avec `min_instance_count = 1` et
  `cpu_always_allocated = false`, l'instance existe mais son processeur est bridé entre les requêtes,
  le travail s'exécute donc lentement. La combinaison dont vous avez besoin dépend de votre utilisation
  des abonnements et des alertes ; cela n'a pas été mesuré sur ce module.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan (plan-time).

#### Points de vigilance {#watch-out-for-2}

- Les descriptions de variables recommandent au moins 1 vCPU et 2 GiB pour la JVM de Metabase ; des tailles inférieures
- la rendent lente au démarrage et risquent d'épuiser le budget de la sonde de disponibilité (readiness) au démarrage.
- `container_port` doit rester à 3000 — le module définit `MB_JETTY_PORT=3000`, Metabase écoute donc
  sur ce port, peu importe ce que dit ce champ.
- **Conservez `container_image_source = "custom"`.** Le formulaire propose également `prebuilt`, qui exécute
  l'image standard `metabase/metabase` sans le point d'entrée de ce module. Rien ne mapperait alors les
  variables `DB_*` de la plateforme vers `MB_DB_*`, et l'image standard retomberait sur sa base de données
  intégrée basée sur des fichiers, située sur le propre disque du conteneur — perdant ainsi chaque utilisateur, question et tableau de bord lors
  du prochain redémarrage. Non testé sur ce module ; cela découle de l'image et du point d'entrée.
- `execution_environment = "gen1"` est refusé au moment du plan (plan-time) lorsque NFS est activé (NFS est désactivé par
  défaut ici).
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible ; revenir à 0
  supprime ce test de disponibilité.
- La valeur par défaut autorise déjà trois instances. Les instances de Metabase se cordonnent via la base de données
  d'application partagée plutôt que via Redis ; l'exécution de plus d'une instance n'a pas été testée sur ce
  module.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 3
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

La réversion crée une révision supplémentaire et arrête la facturation always-on.

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Metabase et exiger une connexion Google avant quiconque d'accéder à la page de connexion de Metabase.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) IAP et voir les règles de validation au plan-time.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'all' pour l'internet public, 'internal' pour le VPC uniquement. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé via le réseau VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification d'identité Google avant d'accéder à Metabase. Recommandé pour les déploiements internes ou réservés aux administrateurs. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels autorisés à accéder via IAP. Utilisez le format 'user:email@example.com'. |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. Utilisez le format 'group:name@example.com'. |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/health` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à Metabase.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` montre
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Règles de validation, sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est intentionnel : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Metabase accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine tous les appels sortants de Metabase — vers les sources de données que vous connectez, SMTP pour les abonnements — via le VPC et Cloud NAT. Vérifiez que le service renvoie toujours 200. Une source de données qui restreint les IP sources par liste blanche voit l'adresse NAT, qui n'est pas fixe à moins que le NAT du socle ne réserve des adresses statiques.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invoker manquante ; une réponse provenant de Metabase elle-même = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le `enable_cdn` du lab 10.
- IAP ajoute une connexion en amont de Metabase ; Metabase nécessite toujours sa propre authentification derrière.
- IAP constitue une deuxième barrière dès le premier déploiement également : la page de connexion de Metabase n'est alors accessible que par les utilisateurs que vous autorisez.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison d'invoker public.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en texte clair au nom d'identifiant en secret · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run. À utiliser pour la configuration de Metabase telle que le fuseau horaire Java, les paramètres d'intégration ou les feature flags. (ex. : &#123; JAVA_TIMEZONE = "America/New_York", MB_EMBEDDING_ENABLED = "true" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de variable au nom de secret Secret Manager. (ex. : &#123; MB_EMAIL_SMTP_PASSWORD = "metabase-smtp-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0 à 300. (ex. : 30) |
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

**Mise à jour**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au plan-time.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est mis en rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et faites un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce que l'Restauration de la base de données applicative de Metabase implique.

**Vous allez :** modifier le planning et la période de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression cron pour le job de sauvegarde automatisé de la base de données. Laissez vide pour désactiver. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde. (ex. 7) |
| `enable_backup_import` | `false` | **No** | Déclenche un job unique d'import de base de données lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'import de sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde : 'sql', 'tar', 'gz', 'tgz', 'tar.gz' ou 'zip'. |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à restaurer dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un simple nom de fichier, pas d'URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true. (ex. 'backup.sql', '2024-01-15-dump.sql.gz') |

**Ce qu'une sauvegarde couvre et ce qu'une restauration lit.** Le job de sauvegarde extrait la **base de données applicative** de Metabase : utilisateurs, groupes et autorisations, questions enregistrées, tableaux de bord, collections, paramètres de connexion de vos sources de données et paramètres propres à Metabase. Elle ne **contient pas** les données des sources auxquelles vous vous connectez — Metabase les interroge en direct. Comme Metabase ne conserve aucun fichier, cet export constitue l'intégralité de son état. `backup_file` est un simple nom de fichier situé dans `gcs-$SERVICE-backups` ; l'import lit exactement cet objet. La configuration de Metabase n'intègre aucun export d'exemple, rien n'y est donc pré-fourni pour vous.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une unique règle de cycle de vie qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette période et conserve les trois plus récentes) ainsi qu'à un nouveau fichier d'export dans le bucket de sauvegardes une fois l'export terminé.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lecture dans le code, non exécutée sur ce module).** Une sauvegarde ne s'applique que sur une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Par conséquent, effectuez un second déploiement avec un autre `application_name` et `deploy_application = false`, puis copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- **Restaurez vers la même version de Metabase que celle qui a généré l'export, ou une version plus récente.** Metabase effectue des migrations ascendantes au démarrage ; une ancienne version de Metabase ne peut pas s'exécuter sur une base de données applicative plus récente.
- Les identifiants de sources de données enregistrés se trouvent dans l'export, chiffrés uniquement si vous avez défini la clé de chiffrement propre à Metabase (`MB_ENCRYPTION_SECRET_KEY`, via `secret_environment_variables` dans le Lab 6) — ce module n'en définit aucune. Considérez le bucket de sauvegardes comme sensible.
- Activer `enable_backup_import` sans avoir préalablement téléchargé le fichier génère un job d'import sans données à lire, entraînant l'échec de l'apply. `backup_file` est un nom de fichier et non un URI.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire pour le service, observer ses actions et ses limites, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses dépendances · observer une vérification de sécurité au moment du plan sur les options Cloud Deploy · *(external)* connecter un dépôt GitHub et lancer un build lors d'un push · *(external)* promouvoir une version à travers dev → staging → prod.
**Durée :** 20 min (autorisation binaire) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle ainsi qu'un jeton d'accès personnel (scopes `repo`, `admin:repo_hook`) ou un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne requiert aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement du code lors d'un push sur GitHub. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. Obligatoire lorsque enable_cicd_trigger est à true. (ex. 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | Jeton d'accès personnel (PAT) GitHub pour l'authentification Cloud Build. Obligatoire lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token pour les dépôts d'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré doté d'étapes de promotion. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique l'exige via des attestations. La politique s'applique à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` ne figure pas sur le formulaire de ce module et n'est pas transmis : le module utilise telle quelle la politique d'autorisation binaire du projet.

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

- **Règle de protection (Guard rail).** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : le plan échoue avec un message explicite.
- **Cloud Deploy** *(external)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. **Sur ce module, le déclencheur ne crée pas de versions Cloud Deploy :** cela nécessite l'élément `cicd_enable_cloud_deploy` de la socle, que ce module n'affiche ni ne transmet. Il reste donc `false` et le déclencheur met directement à jour le service de la première étape. Non exécuté sur ce module.

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestations ; ceci est configuré dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service, sa base de données et ses jobs. Un déploiement préétabli via Cloud Deploy met en miroir son image à l'instar du chemin direct.
- Le jeton GitHub n'est requis que lors de la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql`. Ce module ne crée aucun bucket d'application, l'étape 1 en crée donc un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont exécutés. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root. À activer uniquement lorsque les scripts nécessitent des privilèges élevés. |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue clairement :

```bash
SQL_BUCKET="$PROJECT-$SERVICE-sql"
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sqlscripts/"
echo "$SQL_BUCKET"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<the bucket name printed above>"
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2–3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.
- Les scripts s'exécutent dans **la base de données de l'application Metabase**. Créez vos propres tables, comme ici ; ne modifiez jamais
  les tables propres de Metabase, qui appartiennent à ses migrations.
- **Les deux champs NFS de ce groupe** (`nfs_instance_name`, `nfs_instance_base_name`) choisissent
  quel serveur NFS le module utilise — une VM existante par nom, ou le nom de base pour celle qu'il crée
  lorsqu'aucune n'est trouvée. Ils comptent uniquement lorsque `enable_nfs = true` (Lab 11) ; Metabase laisse NFS désactivé,
  donc avec les valeurs par défaut, ils ne font rien.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez le bucket que vous avez créé : `gcloud storage rm -r "gs://$SQL_BUCKET"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Metabase derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web (WAF),
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · joindre
Metabase sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend la majeure partie du temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge. |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Si défini sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Metabase through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un bannissement basé sur le taux, et les deux URLs de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `metabase.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["metabase.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/api/health" | grep -i location`.
- Vérifiez les accès au CDN sur un asset statique : copiez l'URL d'un fichier JavaScript ou d'image depuis les outils de développement de votre navigateur (onglet Réseau / Network) pendant le chargement de Metabase, puis exécutez
  `curl -sI "<that URL>" | grep -i -E "age|cache"` plusieurs fois.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec l'IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la règle, le certificat et l'IP, et remet l'ingress à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse, et prouver que Metabase n'a besoin ni de l'un ni de l'autre pour conserver son travail enregistré.

**Vous allez :** ajouter un bucket et le monter · relire les points de montage · effectuer une séquence écriture-redémarrage-lecture sur une question enregistrée.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Généralement non requis pour Metabase. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers via GCS Fuse. Nécessite l'environnement d'exécution gen2. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle Chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur. |

**Ce que ce module stocke et où.** Metabase conserve tout ce qu'il enregistre — utilisateurs, questions, tableaux de bord, paramètres — dans sa base de données d'application PostgreSQL, de sorte que le module ne crée aucun bucket d'application et laisse le NFS désactivé. Le montage ci-dessous est uniquement présent pour illustrer le mécanisme de la plateforme ; Metabase ne le lit pas.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD", versioning_enabled = true },
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Apply {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
```

**Séquence écriture-redémarrage-lecture sur le travail enregistré.** Ouvrez la question que vous avez enregistrée à la tâche 2 (ou enregistrez-en une maintenant), puis forcez une nouvelle révision et relisez-la :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Une fois la nouvelle révision démarrée (une ou deux minutes), reconnectez-vous et ouvrez la question : elle est toujours là, car il s'agit d'une ligne dans la base de données de l'application, et non d'un fichier dans le conteneur. (La **Update** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.
- `enable_nfs = true` monte le serveur NFS partagé sur `nfs_mount_path` (`/mnt/nfs`). La description du champ le désigne comme Cloud Filestore ; sur un socle `Services_GCP`, il s'agit de la machine virtuelle NFS partagée. Metabase n'y écrit rien, cela ne vous apporte donc rien.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy` est défini sur true par défaut).
- La propre fonctionnalité de Metabase « télécharger un CSV », lorsque votre version le propose, écrit les lignes téléchargées dans une base de données que vous choisissez dans Metabase, et non dans un fichier — elle n'a donc pas besoin de bucket non plus.

#### Revenir en arrière {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` ainsi que son contenu et retire le montage.

---

### Lab 12 — Backend de base de données (Group 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver et utiliser l'identité de la base de données de l'application, l'exposer sous les noms attendus par une application, et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** identifier quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30-40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Metabase nécessite PostgreSQL. (ex. : 'POSTGRES_15') |
| `db_name` | `"metabase"` | Oui | Nom de la base de données PostgreSQL à créer pour Metabase. (ex. : 'metabase') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"metabase"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Metabase. (ex. : 'metabase') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de la base de données généré aléatoirement. Plage valide : 16–64. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données contient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière possible. Toute connexion à la base de données échoue alors jusqu'à ce que le job de création de base de données soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après une rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run. (ex. : 90) |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_user_env_var_name     = "MYAPP_DB_USER"
db_name_env_var_name     = "MYAPP_DB_NAME"
db_port_env_var_name     = "MYAPP_DB_PORT"
db_password_env_var_name = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Apply {#step-2--apply-10}

**Update**. Ajoute les alias (nouvelle révision), le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `MYAPP_DB_HOST = <private IP>` (égal à `DB_IP`). **Ils diffèrent intentionnellement** : une application connectée à l'alias se connecte via TCP à l'adresse IP privée et a besoin de `sslmode=require` ; celle qui lit `DB_HOST` utilise le socket. `MYAPP_DB_PASSWORD` est une référence de secret. Metabase lui-même ne lit aucun de ces alias — ils sont destinés aux logiciels qui attendent d'autres noms ; les propres valeurs `MB_DB_*` de Metabase sont définies par le point d'entrée (tâche 2). `service_url_env_var_name` ne figure pas sur le formulaire de ce module et n'est pas transmis.

Effectuez maintenant la rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s "$SERVICE_URL/api/health"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===`, une nouvelle version `ENABLED` avec la précédente `DISABLED` (conservée pour le retour arrière), et `/api/health` toujours `{"status":"ok"}`. Les instances lisent le mot de passe au démarrage, donc pour prouver qu'une *nouvelle* instance utilise le mot de passe, forcez-en une : appliquez une **Update** avec une modification inoffensive (ex. `environment_variables = { ROTATION_CHECK = "1" }`) et reconnectez-vous à Metabase.

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- **`db_name` et `db_user` ne nomment rien.** Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` sur la révision reste inchangé. Le socle nomme toujours la base de données et l'utilisateur d'après le service (`$SERVICE`, les tirets étant remplacés par des underscores), quels que soient ces deux champs.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données contient toujours l'ancien mot de passe. Pour récupérer, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type` sur un déploiement en cours d'exécution.** Le formulaire le permet, mais cela déplace l'application vers un autre moteur (ou aucun), et le point d'entrée de ce module indique toujours à Metabase que sa base de données d'application est PostgreSQL. Sur un socle `Services_GCP`, `MYSQL` exige également que le socle fournisse une instance MySQL, sinon le plan échoue.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à un défaut TLS — corrigez les identifiants.

#### Revenir en arrière {#revert-10}

Remettez les six champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de service de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret. Si vous avez modifié `db_name` ou `db_user`, remettez-les à `metabase`.

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrents autour de Metabase sans perdre
> les jobs essentiels `db-init` et `create-admin` du module.

**Vous allez :** enchaîner un job d'initialisation après `db-init` · ajouter un job planifié et l'exécuter à la demande · voir
comment votre liste se combine avec celle du module.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. Laissez vide pour utiliser le job db-init par défaut. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées sous forme de jobs Cloud Run déclenchés par Cloud Scheduler. |

**Comment votre liste se combine avec celle du module.** Sur ce module, `initialization_jobs` est transmis
directement au socle, qui **la fusionne avec les jobs du module par nom**. Le module comporte deux
jobs, qui s'exécutent tous deux lors du premier déploiement et à nouveau chaque fois qu'un job ou son image change. `db-init` (image `postgres:15-alpine`, script `db-init.sh` issu de la
configuration de Metabase, trois essais, délai d'attente de 600 secondes) crée le rôle et la base de données et peut
être relancé sans risque. `create-admin` (propre image de Metabase) crée ensuite `admin@example.com` si Metabase
n'a pas encore d'utilisateur. Ainsi, une liste contenant uniquement votre propre job conserve les deux, et un job que vous nommez `db-init`
**remplace** celui du module.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after the module's db-init
    name = "lab-marker", description = "Prove an init job ran after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "lab-cron", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["echo 'lab cron ran' && date -u"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-lab-cron` ainsi que le déclencheur du planificateur, et exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp
gcloud logging read "resource.labels.job_name=\"$SERVICE-db-init\"" --project="$PROJECT" \
  --limit=30 --format="value(textPayload)" | grep -E "DB Init|Database|User"   # db-init still ran

gcloud scheduler jobs describe "$SERVICE-lab-cron-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-lab-cron-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-cron\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab cron ran"
```

Attendu : `db-init` et `lab-marker` ont tous deux réussi, `lab-marker` s'étant terminé après `db-init`, et
le journal de `db-init` se terminant par `=== DB Init Complete ===` ; le planificateur est `ENABLED` avec votre cron,
et l'exécution manuelle journalise `lab cron ran`.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et faites un nouvel apply : le job du planificateur devient `PAUSED`.
- Ajoutez `secret_env_vars` à un job pour lui attribuer un secret par son nom.
- Pour modifier le job de base de données lui-même, ajoutez une entrée nommée `db-init` qui pointe vers le script
  du module, `script_path = "../Metabase_Common/scripts/db-init.sh"` (les chemins relatifs sont résolus
  par rapport au socle), avec `image = "postgres:15-alpine"`. Le socle ajoute
  lui-même `DB_PASSWORD` et `ROOT_PASSWORD` à chaque job.

#### Points de vigilance {#watch-out-for-11}

- Un job que vous nommez `db-init` remplace celui du module ; s'il ne crée pas le rôle et la base de données,
  le Metabase d'un nouveau déploiement ne pourra pas se connecter à sa base de données.
- Les jobs d'initialisation contournent le point d'entrée du conteneur de Metabase ; ce sont des conteneurs ordinaires exécutant votre commande.
- Les Cloud Run Jobs nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés ; `db-init` et `create-admin` sont conservés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Metabase par rapport à son temps de démarrage JVM, obtenir un test de disponibilité qui
> vous alerte par bip, et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/api/health` ·
ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) de Cloud Run. Metabase (JVM) nécessite un délai initial généreux d'au moins 120 secondes. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) de Cloud Run. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "metabase-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 120, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

Les valeurs par défaut : la sonde de démarrage appelle `/api/health` après 120 secondes, puis toutes les 10 secondes, et
abandonne après 15 échecs — soit environ 4 minutes et demie au total, dimensionné pour la JVM et les
migrations de Metabase ; la sonde de vivacité appelle `/api/health` toutes les 30 secondes après 120 secondes et
redémarre le conteneur après 3 échecs. Les deux sont actives sur la révision.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) ainsi que votre règle d'alerte,
et déploie une nouvelle révision pour la modification des sondes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/api/health` ciblant l'hôte du service (ou le nom d'hôte
du réseau d'équilibrage de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-metabase-request-volume`. Dans la console,
**Monitoring → Uptime checks** (tests de disponibilité) montre que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et faites un nouvel apply : le test de disponibilité est supprimé. C'est délibéré — un
  test ciblant un service à mise à l'échelle à zéro (scale-to-zero) signale soit qu'il est hors service pendant qu'il dort, soit le maintient actif
  et le facture silencieusement comme toujours actif.
- Modifiez `startup_probe_config` et constatez qu'aucun changement ne se produit sur la révision — confirmant ainsi quels champs
  sont modifiables en direct.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : l'interface front-end de Cloud Run répond elle-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors même que le service est sain.
- Ne réduisez pas le budget de la sonde de démarrage : le démarrage de la JVM de Metabase ainsi que ses migrations de schéma —
  lors du premier démarrage et à nouveau après chaque mise à niveau de version — peuvent prendre plusieurs minutes, et une
  révision dont la sonde de démarrage abandonne ne reçoit jamais de trafic.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 120, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module transmet à l'application concernant Redis et comment la définition d'un mot de passe modifie ce comportement.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active la configuration Redis en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Metabase ne nécessite pas Redis ; laissez cette valeur à false sauf si un plugin ou une configuration personnalisée en a besoin. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis injecté sous la forme REDIS_HOST. Utilisé uniquement lorsque enable_redis est défini sur true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis injecté sous la forme REDIS_PORT. Utilisé uniquement lorsque enable_redis est défini sur true. (ex. : '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification du serveur Redis. Laissez ce champ vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Utilisé uniquement lorsque enable_redis est défini sur true. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; dès qu'il est renseigné, le socle injecte REDIS_AUTH en tant que secret (SECRET) plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été relancée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit uniquement `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire elle-même l'URL à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; elles ne le modifient pas. Des valeurs incorrectes entraînent l'impossibilité pour l'application de se connecter, bien que le déploiement réussisse.
- **Metabase n'utilise pas Redis.** L'application ne lit aucune de ces variables, ce lab montre donc uniquement le câblage de la plateforme ; conservez `enable_redis = false` pour les déploiements réels.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

Les variables Redis disparaissent de la révision et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ / DATA_WRITE / ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont consignées dans les logs mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Découvert automatiquement si le champ est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud (Cloud Audit Logs) détaillés pour tous les services GCP pris en charge. |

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

**Mise à jour (Update)** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été relancée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Si VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **même si vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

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

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la nouvelle révision saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle (scale)** en modifiant les entrées du nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également réexécutés à chaque **Update**.

6. **Effectuez une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** pour inspection ou maintenance. L'instance partagée n'a généralement qu'une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveillez les quotas régionaux.** Un service actif en permanence (always-on) monopolise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux (Logs Explorer) :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Monitoring** — ouvrez le tableau de bord Cloud Run pour le service et consultez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur (CPU) et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance au chaud (Lab 14) ; confirmez qu'il est au vert dans Surveillance → Tests de disponibilité (Monitoring → Uptime checks), et consultez Alertes → Règles (Alerting → Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux** (**Logging → Logs Explorer**) avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus probables. Ce sont des diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y trouver des erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche définitivement la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 15) — la page 404 de l'application, la page 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou la page 404 du trafic entrant (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **La santé est correcte mais l'application se comporte mal :** `/api/health` indique seulement que Metabase est opérationnel ; lisez le journal de démarrage (Task 2, étape 2) pour savoir comment il a atteint sa base de données et quelle URL de site il a choisie.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit correspond à la nouvelle tentative sans SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si votre `initialization_jobs` possède son propre `db-init`, c'est celui-ci qui s'exécute à la place du job intégré.
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` via le frontal ; utilisez `/api/health` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance (scale to zero).
- **Travail sauvegardé manquant après un redémarrage :** vérifiez que la révision exécute l'image personnalisée de ce module (`container_image_source = "custom"`, Lab 4) et que le journal de démarrage affiche `Set MB_DB_HOST` ; sans cela, Metabase conserve ses données sur le disque du conteneur (Lab 11).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces vérifications s'activent avant toute modification (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (Cloud Build → History).
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière activée, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est épuisé par les services permanents (always-on) ; réduisez les autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Trash**) (**Supprimer** (**Delete**)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**) (depuis la même boîte de dialogue **Supprimer** (**Delete**)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments qui n'appartiennent pas au module — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; inoffensif |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagé ; à conserver ou à supprimer délibérément |
| Lab 9 | Le bucket SQL que vous avez créé, et les fichiers locaux `01-create.sql` / `02-insert.sql` | `gcloud storage rm -r "gs://$SQL_BUCKET"` ; supprimer localement |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur (serverless) du service — attendez 20 à 30 minutes et relancez **Supprimer** (**Delete**).

---

### Notes propres à Metabase pour les tâches 3 à 6 {#metabase-specific-notes-for-tasks-36}

- **La base de données de l'application contient tout l'état de Metabase.** Les utilisateurs, les questions, les tableaux de bord et les connexions aux sources de données y sont stockés sous forme de lignes ; les sauvegardes `db-export` (Lab 7) couvrent tout ce que le module conserve. Les données des sources que vous connectez n'appartiennent pas à Metabase et ne sont pas sauvegardées ici.
- **Mise à niveau de Metabase.** Définissez `application_version` sur une balise (tag) Metabase plus récente (Lab 3) après avoir effectué une sauvegarde. La nouvelle révision migre la base de données lors de son premier démarrage ; ne faites jamais reculer la version.
- **La révision ne devient jamais prête.** Lisez le journal de révision. `WARNING: DB_IP not set and JDBC cannot
  use Unix sockets` signifie que Metabase n'a pas d'adresse TCP pour la base de données ; `Timed out waiting for
  database` signifie que l'IP privée était injoignable ; une révision qui est encore en cours de migration lorsque la sonde de démarrage abandonne a besoin d'un budget de sonde de démarrage plus important (Lab 14) ou de plus de processeur/mémoire (Lab 4). Une erreur d'authentification après un changement de longueur de mot de passe nécessite de relancer `$SERVICE-db-create` (Task 3, étape 5).
- **Les liens dans les e-mails pointent vers le mauvais hôte.** Le script de démarrage définit `MB_SITE_URL` sur la propre adresse du site, avec un équilibreur de charge (load balancer) pointant vers son nom public. Définissez-le vous-même pour en utiliser un autre (Lab 6).
- **Qui est l'administrateur ?** `admin@example.com`, créé par le job `create-admin`. Sur un site qui possédait déjà des utilisateurs, le job ne change rien : vérifiez la liste des utilisateurs pour y trouver les comptes que vous ne connaissez pas.
- **Le mot de passe généré ne permet pas de se connecter :** c'est le *premier* mot de passe. Le déploiement ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans Metabase.
- **Démantèlement (Tear-down).** La suppression du déploiement supprime la base de données de l'application Metabase, ainsi que tous les utilisateurs, questions et tableaux de bord. Effectuez d'abord une sauvegarde `db-export` si vous pensez en avoir besoin ultérieurement.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Table explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables propres à Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés correspondent 1:1 aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à faux pour le parcours de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est obtenue par tout déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque cette option est vraie (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-la à faux pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources (par exemple, 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'). |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à emprunter (impersonation) lors de l'appel aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple situé dans le bucket de sauvegardes. Modifier ceci ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non transmis par ce wrapper, il n'a donc aucun effet (Lab 8). |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Définissez à 0 pour désactiver le nettoyage. Non référencé dans ce module. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service. **Non transmis par ce wrapper**, le configurer n'a donc aucun effet. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole autre que HTTP/loopback que la communication de service à service de Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 &#125;]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous forme de `<NAME>_URL` (ou `output_env_var_name`). L'accès par défaut est strictement interne (internal-only). |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). Non transmis par ce wrapper. |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom lisible par l'homme pour l'UI de la plateforme et les tableaux de bord. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (optionnel `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Idem ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Oui | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes qu'un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant de s'interrompre. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai global du build. Définissez cette valeur à au moins le produit du délai d'expiration de la tâche (task timeout) du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secret Secret Manager pour lesquels la charge de travail (workload) SA a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide lors du déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'elle est appelée depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'elle est appelée depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'utiliser la découverte. |
| `startup_probe_config` | voir `variables.tf` | Oui | Porte d'entrée (gate) avant qu'une instance ne recoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

<!-- translated-from: docs/labs/Metabase_CloudRun.md @ ce7fdd13 sha256:1e80a94ad26a -->

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement & Isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de Metabase avec son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommage du nom d'affichage et de la description de l'application, mise à jour de `application_version` et suivi de la nouvelle image et de la révision produite |
| Lab 4 — Exécution & Passage à l'échelle | Dimensionnement du CPU et de la mémoire pour la JVM, choix d'allouer ou non une instance toujours active pour les abonnements planifiés et la synchronisation, suppression des démarrages à froid (cold starts) et répartition du trafic entre les révisions |
| Lab 5 — Ingrès, VPC & IAP | Contrôle des accès à l'URL `run.app` et ajout d'une authentification Google en amont de Metabase |
| Lab 6 — Variables d'environnement & Secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation du déplacement automatique d'une variable portant un nom d'identifiant vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde & Maintenance | Modification du planning de sauvegarde de la base de données, réalisation d'une sauvegarde à la demande, et compréhension des étapes nécessaires à la restauration de la base de données applicative de Metabase |
| Lab 8 — CI/CD & Intégration GitHub | Activation de Binary Authorization et lecture de la politique associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée & SQL | Préparation de scripts SQL ordonnés dans un bucket et exécution de ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Protection de Metabase par un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou un domaine personnalisé |
| Lab 11 — Cloud Storage & NFS | Ajout d'un bucket et d'un point de montage GCS Fuse, et vérification que le travail sauvegardé de Metabase persiste lors d'une nouvelle révision sans stockage de fichiers |
| Lab 12 — Backend de base de données | Localisation de la base de données de l'application et de ses identifiants, ajout d'alias de variables d'environnement pour ceux-ci, et exécution de bout en bout d'une rotation automatique de mot de passe |
| Lab 13 — Jobs & Tâches planifiées | Ajout de votre propre job d'initialisation chaîné après `db-init`, et d'un job planifié exécuté à la demande |
| Lab 14 — Observabilité & Santé | Lecture des sondes dimensionnées pour la JVM de Metabase, création d'un test de disponibilité sur `/api/health` et d'une politique d'alerte personnalisée |
| Lab 21 — Redis Cache | Examen précis des variables Redis injectées par le module et de l'impact de la configuration de `redis_auth` sur celles-ci |
| Lab 22 — VPC Service Controls & Journalisation d'audit | Activation d'une journalisation d'audit détaillée, tentative de mise en place d'un périmètre VPC-SC, et vérification de sa création effective |
