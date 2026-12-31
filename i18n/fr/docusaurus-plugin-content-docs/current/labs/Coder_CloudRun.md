---
title: "Coder sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Coder sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Coder_CloudRun.md @ ce7fdd13 sha256:78c690177cbf -->

# Coder sur Cloud Run — Guide de lab {#coder-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Coder_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 30 à 45 minutes, dont la majeure partie passée à attendre le build de l'image, le job de base de données et le premier déploiement ; chaque lab thématique 10 à 45 minutes ; l'ensemble des labs de bout en bout environ 7 heures.

Coder est une plateforme auto-hébergée pour des environnements de développement distants : son plan de contrôle (interface Web et API) stocke les utilisateurs, les modèles et les espaces de travail dans PostgreSQL, et son provisioner intégré exécute des *templates* Terraform qui créent les espaces de travail réels (machines virtuelles, conteneurs) dans un emplacement de votre choix.
Le module **Coder on Cloud Run** exécute **uniquement le plan de contrôle**. Il crée une image de surcouche légère avec Cloud Build (`FROM ghcr.io/coder/coder:<tag>` ; `application_version = "latest"` est mappé sur
l'élément épinglé `v2.24.1`) dont le point d'entrée construit les éléments `CODER_PG_CONNECTION_URL` et
`CODER_ACCESS_URL` de Coder à partir des valeurs injectées par le socle, puis lance l'élément `coder server` sur le port
**3000**. Il s'exécute sous la forme d'exactement une instance toujours allouée (`min = max = 1`,
`cpu_always_allocated = true`, 2 vCPU / 4 Go) face à une base de données **PostgreSQL 15** sur l'instance Cloud SQL partagée, créée par un job `db-init` ; Coder applique ses propres migrations de schéma au démarrage. Les éléments spécifiques à Coder (le Dockerfile de surcouche et son point d'entrée, le port, les
sondes `/healthz`, le script `db-init` et un bucket `gcs-<service>-storage`) proviennent de la configuration d'application Coder partagée (`Coder_Common`) ; tout le reste — réseau, base de données, jobs, sécurité et surveillance — provient du socle App_CloudRun.

**Le module n'ajoute aucun backend d'espace de travail.** Un Coder tout juste installé ne possède aucun modèle ; vous en ajoutez un qui cible l'infrastructure de votre choix, avec ses propres identifiants. Cloud Run ne peut pas exécuter Docker ni des conteneurs privilégiés, de sorte que les modèles qui créent des espaces de travail à l'intérieur du conteneur Coder ne peuvent pas fonctionner ici.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non la création de templates Coder. Il regroupe plusieurs labs en un seul : tout le monde déploie et vérifie une référence de base, puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer une référence avec les valeurs par défaut et la vérifier, y compris en vous connectant en tant que propriétaire de Coder. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer Coder avec les valeurs par défaut, se connecter en tant que propriétaire et identifier chaque ressource créée | 30–45 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Coder sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Barrière uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Définir le nom d'affichage et la description du service, épingler `application_version` et retracer la nouvelle image ainsi que la révision produite | 15–20 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le plan de contrôle de Coder, maintenir ses connexions de provisioner et d'agent actives, et comprendre pourquoi il reste limité à une seule instance | 30–40 min | Oui (instance toujours active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôlez qui peut accéder à l'URL `run.app` et activez la connexion Google pour Coder | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injectez des variables d'environnement en clair et dans Secret Manager, observez le déplacement d'une variable nommée d'après un secret vers Secret Manager, et découvrez les variables `CODER_*` définies par le wrapper | 20 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammez la sauvegarde de la base de données, lancez-en une à la demande et identifiez le fichier lu lors d'une restauration | 20 à 30 min | Faible | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparez des scripts SQL ordonnés dans le bucket de réserve du module et faites-les exécuter par le module sur la base de données de Coder | 20 à 30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placez un équilibreur de charge HTTPS global et un WAF devant Coder sur un domaine personnalisé ou nip.io, et pointez `CODER_ACCESS_URL` vers celui-ci | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajoutez un bucket et un point de montage GCS Fuse, et vérifiez que l'état de Coder survit à un redémarrage car il réside dans PostgreSQL | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Retrouvez la base de données et les identifiants de Coder, comprenez la connexion du wrapper et exécutez une rotation automatique de mot de passe de bout en bout | 30 à 40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajoutez votre propre job après le job intégré `db-init`, et ajoutez un test de santé planifié | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajustez les sondes de Coder, créez un test de disponibilité sur `/healthz/` et une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte, et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez le plan de contrôle de Coder depuis la plateforme RAD, connectez-vous en tant que propriétaire et localisez l'ensemble des ressources qu'il provisionne.
- Expliquez comment le wrapper connecte Coder à Cloud SQL, quelle URL Coder annonce et quels paramètres peuvent perturber l'un ou l'autre de manière silencieuse.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée** et un quota de processeur Cloud Run régional suffisant pour une instance toujours active de 2 vCPU.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Coder (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous fournissez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image du wrapper avec Cloud Build (`FROM ghcr.io/coder/coder:v2.24.1`), crée le secret du mot de passe de la base de données, exécute le job `db-init` (qui crée le rôle et la base de données vide) et démarre le service ; Coder migre son schéma au premier démarrage. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la compilation de l'image monopolisent l'essentiel du temps ; ces deux étapes sont ignorées lorsque `Services_GCP` fournit déjà l'instance et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~coder" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La configuration de référence par défaut : 2 vCPU / 4 GiB, CPU toujours alloué, exactement une instance (`min = max = 1`), gen2, trafic entrant `all` (public), délai d'expiration des requêtes de 300 secondes, PostgreSQL 15 avec le socket Cloud SQL monté sur `/cloudsql`, pas de NFS, pas de Redis, et trois buckets : `gcs-$SERVICE-data` (provenant du paramètre par défaut `storage_buckets`), `gcs-$SERVICE-storage` (ajouté par la configuration de Coder) et `gcs-$SERVICE-backups` (celui du socle). **Rien ne monte aucun d'entre eux** ; Coder conserve son état dans PostgreSQL.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Coder est démarré. Utilisez `/healthz/` **avec la barre oblique finale (slash)** :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz/"   # 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz"    # 404 — not a fault
   ```

   Les deux résultats proviennent de l'enregistrement du 15-08-2026. Les sondes de démarrage et de vivacité appellent directement `/healthz` sur le conteneur et réussissent ; une requête pour `/healthz` via l'URL publique n'atteint pas le gestionnaire de santé de Coder. Ne pointez jamais un test de disponibilité vers `/healthz` (Lab 14).

2. Vérifiez le résultat de la construction du point d'entrée. Il enregistre ses décisions dans les journaux (jamais le mot de passe) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -A5 "cloud-entrypoint"
   ```

   Attendu : `PG host: <private IP> (sslmode=require)`, `PG database` préfixé par le locataire et `PG user` (nommé d'après `$SERVICE`, et non `coder`), ainsi qu'un paramètre `CODER_ACCESS_URL` égal à `https://<service>-<project-number>.<region>.run.app`. Bien que le socket Cloud SQL soit monté, Coder se connecte via **l'adresse IP privée avec TLS** de l'instance : son pilote ne peut pas accepter de chemin de socket à l'intérieur d'une URL, le point d'entrée privilégie donc `DB_IP`. L'URL d'accès est l'adresse que Coder transmet aux navigateurs, aux clients en ligne de commande (CLI) et aux agents de workspace ; sa forme peut différer de `$SERVICE_URL`, et toutes deux atteignent le même service.

3. Le module a créé le compte **owner** avant que le service ne soit accessible, afin que personne d'autre ne puisse se l'approprier. L'adresse e-mail est celle fournie par l'entrée `admin_email` (par défaut `admin@example.com`) ; le mot de passe se trouve dans Secret Manager, et la sortie de déploiement `admin_password_secret` indique le nom du secret :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~coder AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Utilisez l'une et l'autre partout où ce lab mentionne `<owner-email>` et `<owner-password>`. Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous, puis confirmez que le compte fonctionne via l'API :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SERVICE_URL/api/v2/users/login" \
     -H 'Content-Type: application/json' -d '{"email":"<owner-email>","password":"<owner-password>"}'   # 201
   ```

   *Une connexion renvoyant le code 201 après le remplacement d'un pod provient de la configuration de référence du 12-09-2026.*

4. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # …-db-init, …-db-export
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"                              # the DB password
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                               # data, storage, backups
   ```

   Il est normal d'avoir une liste de templates vide dans l'interface utilisateur de Coder : c'est à vous d'ajouter des templates.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Coder avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs autorisés à accéder via IAM et à recevoir les alertes de surveillance (par exemple, ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module (par exemple, &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                       # alerts + project access
resource_labels              = { environment = "lab", team = "devex" } # lowercase keys/values
dedicated_service_account_id = "coder-lab-sa"    # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouveaux attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et des règles d'alerte, à des modifications d'étiquettes sur les ressources existantes ainsi qu'à une **nouvelle révision** (le compte de service fait partie du template de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: coder-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~coder-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Coder still works under the new identity (DB password secret + database reachable)
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SERVICE_URL/api/v2/users/login" \
  -H 'Content-Type: application/json' -d '{"email":"<owner-email>","password":"<owner-password>"}'   # 201
```

#### Pour aller plus loin {#explore-further}

- Comparaison avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé a accès aux secrets de toutes les applications du tenant ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Le compte d'exécution est également l'identité sous laquelle le provisioner intégré de Coder exécute les templates, sauf si un template fournit ses propres identifiants. Un compte restreint constitue la valeur par défaut sûre ; accordez délibérément les permissions cloud d'un template plutôt que d'élargir le compte partagé.
- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération lors d'une période calme. Effacer cette valeur ramène Coder sur le compte partagé.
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

> **Objective:** changer le nom et la description de Coder, et suivre un changement de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir le nom d'affichage et la description du service · épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Temps :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** choisissez un tag de version Coder (préfixe `v`, par exemple la forme du `v2.24.1` par défaut) dans la liste des tags `ghcr.io/coder/coder`.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"coder"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets Secret Manager. (par exemple, 'coder') |
| `display_name` | `"Coder"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme. (par exemple, 'Coder') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par exemple, 'Plan de contrôle Coder sur Cloud Run') |
| `application_version` | `"latest"` | Oui | Tag de version Coder à déployer (associe 'latest' à un tag épinglé dans le module Common). Incrémentez cette valeur pour déclencher un nouveau build d'image et une nouvelle révision. (par exemple, 'v2.24.1') |

**Ce qui s'applique ici.** Sur ce module, le nom d'affichage est `display_name` (le `application_display_name` du Groupe 0 n'est pas transmis), et `description` est inscrit dans le champ de description du service Cloud Run (le `application_description` du Groupe 0 n'est pas transmis non plus). `application_version` est le tag amont avec lequel le wrapper est `FROM`, passé en tant qu'argument de build `CODER_VERSION` ; le `latest` par défaut est associé à `v2.24.1`, de sorte qu'un nouveau build avec la valeur par défaut ne récupère jamais un Coder plus récent.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Coder (lab)"                                  # free text, safe to change any time
description         = "Coder control plane for the lab"              # written to the service description
application_version = "<a-coder-release-tag>"                        # was "latest" (= v2.24.1) — new build + revision
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** avec le mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; Coder migre son schéma au démarrage si la version l'exige. Les champs de nom mettent à jour le service en place.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/coder:<your tag> (or its digest)

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it, and the new revision serving
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SERVICE_URL/api/v2/users/login" \
  -H 'Content-Type: application/json' -d '{"email":"<owner-email>","password":"<owner-password>"}'   # 201
```

Le compte propriétaire de la tâche 2 se connecte toujours : l'état se trouve dans PostgreSQL, et non dans la révision.

#### Pour aller plus loin {#explore-further-1}

- Nouvel apply avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé.
- Lire la version en cours d'exécution depuis Coder lui-même : la version s'affiche dans le pied de page de l'interface web et dans la sortie `coder version` d'une CLI connectée à `$SERVICE_URL`.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement** — même si le formulaire indique que `application_name` peut être mis à jour sans risque. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service et une **base de données** flambant neufs, et rend orphelins ou détruit les anciens avec l'ensemble des enregistrements des utilisateurs, des templates et des workspaces.
- Ne passez pas à une version de Coder **plus ancienne** que celle qui a migré la base de données ; les migrations de Coder vont de l'avant. Effectuez d'abord une sauvegarde (Lab 7).

#### Rétablir {#revert-1}

Restaurez `display_name = "Coder"` et le `description` par défaut. Conservez le `application_version` épinglé ou rétablissez-le à `latest` (ce qui reconstruit `v2.24.1`).

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le plan de contrôle de Coder, maintenir actives ses connexions de provisioner et d'agent, et comprendre pourquoi il s'exécute sous la forme d'une seule et unique instance.

**Vous allez :** augmenter le CPU/la mémoire et le délai d'expiration des requêtes · observer le CPU toujours actif dont le provisioner a besoin · lire quels champs d'exécution sont dynamiques et lesquels casseraient le wrapper · répartir brièvement le trafic.
**Temps :** 30 à 40 min · **Coût :** oui — la configuration par défaut facture déjà une instance à 2 vCPU en continu · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | Oui | Détermine la source de l'image de conteneur. Utilisez « prebuilt » pour déployer directement une image existante, ou « custom » pour builder une image modifiée à partir du code source à l'aide de Cloud Build. |
| `container_image` | `""` | Oui | URI complet de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Coder par défaut. |
| `cpu_limit` | `"2000m"` | Yes | Limite de processeur allouée à chaque instance de conteneur. (par ex., '2000m') |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Coder nécessite au moins 2Gi pour un fonctionnement fiable. (par exemple, '4Gi') |
| `cpu_always_allocated` | `true` | Oui | Si défini sur true, le CPU est alloué à tout moment (cpu_idle=false, facturation basée sur l'instance). Défini par défaut à TRUE pour Coder : `coder server` exécute des démons de provisioner intégrés IN-PROCESS qui interrogent continuellement la base de données à la recherche de builds de workspace en attente, et termine en outre les connexions des agents de workspace — ce travail de fond se bloque en cas de limitation basée sur les requêtes. Conservez la valeur true (associée à min_instance_count>=1). Ne définissez false que pour un déploiement d'évaluation de type interface seule où aucun workspace n'est provisionné. |
| `container_resources` | `null` | Yes | Limites de ressources processeur et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex., '2000m'). memory_limit est spécifié en Mo ou Go (par ex., '4Gi'). Lorsqu'il est défini, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. Défini par défaut à 1 pour Coder : les démons de provisioner in-process du plan de contrôle doivent rester prêts pour récupérer les builds de workspace et maintenir les connexions des agents. Ne définissez 0 que pour un déploiement d'évaluation de type interface seule. (par exemple, 1) |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances. Doit rester à 1 : le mode multi-réplica de Coder est une fonctionnalité HAUTE DISPONIBILITÉ (HIGH AVAILABILITY), qui nécessite une licence PREMIUM, et ce déploiement ne dispose d'aucune licence. Mesuré en direct le 2026-09-12 sur le serveur en cours d'exécution : /api/v2/entitlements indique high_availability entitlement=not_entitled enabled=false, et après avoir mis à l'échelle le Deployment GKE à 2 (dans la propre ancienne limite maximale de 5 du module), LES DEUX pods ont démarré en 2/2 sans aucun redémarrage ni aucune erreur dans les deux journaux — pourtant, /api/v2/replicas ne listait toujours qu'UN seul réplica, de sorte que le second pod n'a jamais rejoint le maillage de réplicas de Coder, et relay_address est resté vide. Les instances supplémentaires desservent donc l'API et l'UI basées sur Postgres tout en restant en dehors du maillage de relais DERP par lequel transitent les connexions des agents de workspace ; les sessions de terminal et SSH dépendent donc de l'instance que l'équilibreur de charge choisit par hasard. Rien ne échoue au moment du déploiement, ce qui explique précisément pourquoi un plafond plus élevé semble sûr. N'augmentez cette valeur qu'en conjonction avec une licence Coder Premium. |
| `container_port` | `3000` | Yes | Port TCP sur lequel Coder écoute à l'intérieur du conteneur. Défini par défaut à 3000 (CODER_HTTP_ADDRESS). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Yes | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un proxy d'authentification Cloud SQL en sidecar pour des connexions sécurisées via socket Unix à PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Toujours vrai pour Coder (image Docker Hub). |
| `traffic_split` | `[]` | Yes | Allocation du trafic entre les réplicas Cloud Run pour les déploiements canaris. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |

**Ce qui s'applique ici.** `cpu_limit` et `memory_limit` définissent la taille sauf si vous remplissez
`container_resources`, qui **remplace alors les deux**. `cpu_always_allocated = true`,
`min_instance_count = 1` et `max_instance_count = 1` sont intentionnels : les daemons provisioner de Coder
s'exécutent au sein du processus serveur et interrogent la base de données pour les builds, et une seconde instance nécessiterait
le mode haute disponibilité sous licence de Coder (Vue d'ensemble). `container_port` doit rester `3000`, l'adresse
que le wrapper indique à Coder d'écouter. `enable_cloudsql_volume = true` monte la socket, que le
job `db-init` utilise ; Coder lui-même se connecte via l'IP privée dans les deux cas. **Laissez
`container_image_source = "custom"` et `container_image` vides** : `prebuilt` déploie
`ghcr.io/coder/coder` sans le point d'entrée du wrapper, de sorte que rien ne construit l'URL de base de données de Coder ou
l'URL d'accès.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "4000m"   # more provisioner and API headroom
memory_limit         = "8Gi"
cpu_always_allocated = true      # keep — background provisioner work happens between requests
min_instance_count   = 1         # keep — the control plane must stay up for agents
max_instance_count   = 1         # keep — HA is a licensed feature
timeout_seconds      = 3600      # Cloud Run's maximum; long-lived terminal/agent connections end at this limit
service_labels       = { tier = "devex" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz/"   # 200
```

Attendu : `cpu: 4000m` (ou `'4'`), `memory: 8Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'`, `timeoutSeconds: 3600`, plus votre libellé et votre annotation.

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur la précédente :

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`. Deux
  révisions de service signifient deux serveurs Coder à la fois — exactement l'état multi-réplica sans licence
  mesuré par la référence — alors gardez le découpage court et annulez-le.
- Remplissez `container_resources = { cpu_limit = "1000m", memory_limit = "2Gi" }` et lancez apply : la
  révision prend ces valeurs et ignore `cpu_limit`/`memory_limit`. Effacez-le à nouveau.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` en deçà de 2 GiB est inférieur à ce que la description du module elle-même qualifie de fiable pour Coder.
- `min_instance_count = 0` arrête le provisioner et coupe les connexions des agents chaque fois que l'instance
  est supprimée ; à n'utiliser que pour une évaluation axée uniquement sur l'UI.
- `container_image_source = "prebuilt"` est proposé sur le formulaire et marqué comme sûr pour les mises à jour, mais il
  contourne le point d'entrée décrit ci-dessus ; Coder démarre alors sans son URL de connexion à la base de données.
  La correspondance `latest` → `v2.24.1` s'applique également uniquement au build personnalisé.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
timeout_seconds      = 300
container_resources  = null
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (revert) crée une révision supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Coder et exiger une connexion
> Google avant quiconque ne puisse voir la page de connexion de Coder.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic peuvent accéder au service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Contrôle quel trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs autorisés à accéder via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder via l'IAP. (ex. : ['group:support@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/healthz/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/healthz/` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Coder.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme demandeur et aucun `allUsers`.
- **Filets de sécurité, sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est intentionnel : l'activation d'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Coder accessible par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"`chemine les appels sortants de Coder (par exemple vers les
  API cloud approvisionnées par un modèle) via Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = entrée interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission de demandeur manquante ou chemin géré par le frontal
  tel que `/healthz` ; le 404 propre à Coder = mauvais chemin.
- **Les agents de workspace et le CLI `coder` appellent `CODER_ACCESS_URL`.** L'entrée interne ou IAP ferme
  cette URL à tout ce qui se trouve en dehors du VPC ou sans identité IAP, de sorte que les agents sur des machines externes
  ne peuvent pas se connecter. Cette conséquence découle de la conception et n'a pas été testée (aucun workspace n'a
  été construit dans la référence).
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une connexion en amont de Coder ; Coder exige toujours sa propre connexion en aval.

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

> **Objectif :** transmettre la configuration et les identifiants à Coder en toute sécurité, et voir le module
> maintenir les valeurs d'allure confidentielle hors du texte en clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable au nom évocateur de secret · apprendre quelles variables `CODER_*`
le wrapper définit lui-même.
**Durée :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en clair injectées dans la révision Cloud Run. À utiliser pour la configuration de Coder non sensible (par ex., &#123; CODER_TELEMETRY_ENABLE = "false" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer un secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

Coder est entièrement configuré via les variables d'environnement `CODER_*`. La configuration de Coder
définit `CODER_HTTP_ADDRESS = 0.0.0.0:3000` et `CODER_TELEMETRY_ENABLE = false` ; le point d'entrée définit
`CODER_PG_CONNECTION_URL` et `CODER_ACCESS_URL` au démarrage **uniquement s'ils ne sont pas déjà
définis**, de sorte qu'une valeur fournie ici l'emporte. C'est ainsi que vous pointez Coder vers une URL publique
différente (Lab 10). Ne définissez pas `CODER_PG_CONNECTION_URL` vous-même à moins de vouloir remplacer le câblage de la base de données.

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qui est requis pour les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create coder-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ               = "UTC"
  CODER_LAB_MARKER = "group-6"               # plain; Coder ignores unknown CODER_* names
  SMTP_PASSWORD    = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { CODER_LAB_SECRET = "coder-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à la création d'un nouveau secret (pour `SMTP_PASSWORD`), à l'attribution de rôles IAM sur les secrets et à une nouvelle révision. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|CODER_LAB_MARKER|CODER_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Attendu : `TZ` et `CODER_LAB_MARKER` ont des lignes `value:` en texte brut ; `CODER_LAB_SECRET` et
`SMTP_PASSWORD` ont des blocs `secretKeyRef` (pas de texte brut) ; un secret nommé
`secret-$SERVICE-env-smtp-password-...` existe.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et relancez apply : `SMTP_PASSWORD` s'affiche
  désormais en texte clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- `explicit_secret_values = { MY_TOKEN = "<value>" }` écrit une valeur directement dans Secret Manager
  et l'injecte en tant que référence de secret, pour les crédences que vous connaissez au moment du déploiement.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il n'échoue pas),
  et la révision échoue ensuite à démarrer car le secret ne peut pas être résolu.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus au démarrage d'une instance. L'ajout d'une nouvelle version d'un secret référencé n'atteint
  Coder qu'au prochain révision ou redémarrage d'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la politique d'emplacement.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
explicit_secret_values                  = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete coder-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage Cloud Storage) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'import de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (ex. : 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

Tout ce que Coder connaît — utilisateurs, templates, enregistrements d'espaces de travail, clés de signature — se trouve dans la
base de données PostgreSQL, de sorte que l'export de la base de données **est** la sauvegarde de Coder. L'import du socle lit
`backup_file`, un nom de fichier simple au sein de `gcs-$SERVICE-backups` (par défaut `backup.sql`). Rien
ne prépare ce fichier pour Coder : pour restaurer, vous devez d'abord importer un dump sous ce nom.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
- **Restauration (lue depuis le code, non exécutée sur ce module).** Une sauvegarde va uniquement dans une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Faites donc un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Coder applique toutes les migrations plus récentes lors de son prochain démarrage.

#### Points de vigilance {#watch-out-for-5}

- Activer `enable_backup_import` sans téléverser d'abord `backup.sql` produit un job d'importation
  sans fichier à lire, et l'apply échoue par conséquent.
- Une restauration restitue les utilisateurs et les templates, mais pas les espaces de travail eux-mêmes : les machines des espaces de travail résident
  là où vos templates les ont créées.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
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
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer la CI/CD des déploiements directs Cloud Build vers un pipeline Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
# binauthz_evaluation_mode is not passed on by this module: the foundation default ALWAYS_ALLOW applies
```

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de Coder dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module ·
prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20–30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket contenant vos
fichiers `.sql` — ce lab utilise le bucket `gcs-$SERVICE-storage` du module lui-même, que Coder
n'utilise pas.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue bruyamment :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-storage/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-storage"  # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2 à 3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` →
`INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe
  vide n'exécuterait silencieusement rien).

#### Points de vigilance {#watch-out-for-7}

- **Ne modifiez jamais les tables propres de Coder** avec ces scripts : Coder possède son schéma et le migre à
  chaque démarrage ; n'écrivez que dans les tables que vous créez.
- Chaque `.sql` situé sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des
  scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites l'apply. Supprimez les fichiers préparés :
`gcloud storage rm "gs://gcs-$SERVICE-storage/sqlscripts/**"`. La table `lab_order` reste dans la
base de données ; Coder l'ignore.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Coder derrière un équilibreur de charge HTTPS global doté d'un pare-feu
> d'application Web sur un nom d'hôte nip.io ou personnalisé, et indiquer à Coder sa nouvelle adresse.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et commute le trafic entrant) · joindre
Coder sur un nom d'hôte `nip.io` automatique · pointer `CODER_ACCESS_URL` vers celui-ci ·
prouver que les sondes XSS et d'injection SQL sont bloquées.
**Durée :** 30–45 min (le provisionnement du certificat prend le plus clair du temps) · **Coût :** oui — une règle de
transforwarding globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor frontal d'un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

**Lisez ceci d'abord.** Avec Cloud Armor activé, l'URL `run.app` est fermée (le trafic entrant devient exclusivement celui de l'équilibreur de charge), mais le point d'entrée définit toujours `CODER_ACCESS_URL` à partir de l'URL du service `run.app` du socle. Coder annoncerait alors une adresse inatteignable pour quiconque — auprès de la CLI, des agents d'espaces de travail et dans les callbacks OAuth. Définissez vous-même `CODER_ACCESS_URL` (Lab 6) une fois que le nom d'hôte de l'équilibreur de charge est connu.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = false                 # Coder's UI and API are dynamic
```

Après le premier apply, lisez le nom d'hôte (Étape 3) et effectuez un nouvel apply avec :

```hcl
environment_variables = { CODER_ACCESS_URL = "https://<a-b-c-d>.nip.io" }   # Group 6
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15–17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes supplémentaires. Le deuxième apply ajoute uniquement la variable (une nouvelle révision).

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module. La substitution `CODER_ACCESS_URL` est *purement logicielle (code only)*.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Coder through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthz/"                                     # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthz/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthz/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz/"                                         # 404

# After the second apply: the URL Coder advertises
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep "CODER_ACCESS_URL"
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, les règles incluent votre plage d'administration,
les règles SQLi/XSS/LFI/RCE préconfigurées et un blocage basé sur le taux, les deux URLs de sonde renvoient **403**,
et les journaux du point d'entrée enregistrent votre adresse `nip.io` sous la forme `CODER_ACCESS_URL`.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `coder.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["coder.<your-domain>"]` et `CODER_ACCESS_URL` en conséquence. Surveillez
  le certificat à l'aide de `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce
  qu'il soit `ACTIVE`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.
- Les champs d'Artifact Registry de ce groupe (`max_images_to_retain`, `delete_untagged_images`,
  `image_retention_days`) ne peuvent pas purger le registre partagé que Services_GCP possède.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 jusque-là.
- Les règles WAF préconfigurées peuvent mal interpréter le trafic légitime, tel que les téléchargements de templates ou les charges utiles de terminal longues. Si l'utilisation réelle génère des 403, lisez les journaux de la règle avant d'assouplir une règle.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor    = false
enable_cdn            = false
admin_ip_ranges       = []
application_domains   = []
environment_variables = {}    # drop the CODER_ACCESS_URL override with the load balancer
```

Le retour arrière (rollback) supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit l'accès entrant (ingress) à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objective :** ajouter des buckets et des montages GCS Fuse à Coder, et prouver que son état survit à un redémarrage
> sans aucun d'entre eux.

**Vous allez :** ajouter un bucket et un montage GCS Fuse · monter éventuellement le partage NFS partagé · effectuer une opération écriture-redémarrage-lecture sur l'état propre de Coder.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés et des clés KMS ; elles n'ont pas été exercées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **Non** | Provisionne/attache un volume NFS partagé. N'est PAS requis par Coder — le plan de contrôle est stateless (sans état) et conserve TOUT son état dans PostgreSQL, il n'a donc pas besoin de système de fichiers partagé. Désactivé par défaut ; son activation monte le NFS sur nfs_mount_path (qui doit être un vrai répertoire, et PAS un sous-chemin du binaire /opt/coder). |
| `nfs_mount_path` | `"/home/coder/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté (uniquement lorsque enable_nfs=true). DOIT être un vrai répertoire — ne l'imbrique PAS sous /opt/coder, qui est le BINAIRE de Coder (un fichier), ce qui fait qu'un montage sur /opt/coder/storage empêche le conteneur de démarrer. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

**Ce qui s'applique ici.** Le plan de contrôle de Coder conserve tout dans PostgreSQL, de sorte qu'aucun des trois buckets n'est monté par défaut et `enable_nfs` est désactivé. Ce groupe est destiné aux données que **vous** souhaitez voir dans le conteneur — par exemple des fichiers de template ou un cache partagé. `storage_buckets` est fusionné avec le bucket `storage` de la configuration de Coder par `name_suffix` ; passer la liste remplace l'entrée `data` par défaut, redéclarez-la donc si vous souhaitez la conserver.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "templates", versioning_enabled = true },   # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = the storage_buckets entry with the same name
  { name = "templates", bucket_name = "", mount_path = "/home/coder/templates", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-templates` avec le versioning et déploie une nouvelle révision avec le volume. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect gcs-$SERVICE-templates at /home/coder/templates (read-only) and /cloudsql
```

**Écriture-redémarrage-lecture sur l'état de Coder.** Dans l'interface de Coder, créez un élément persistant — par exemple un deuxième utilisateur sous **Users**, ou un template à partir de l'un des exemples de démarrage (la création d'un template ne build pas de workspace). Forcez ensuite une nouvelle révision et relisez-la :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SERVICE_URL/api/v2/users/login" \
  -H 'Content-Type: application/json' -d '{"email":"<owner-email>","password":"<owner-password>"}'   # 201
```

Rechargez l'interface : l'utilisateur ou le template est toujours présent, car il réside dans PostgreSQL. *La base de référence a enregistré le même résultat qu'une connexion 201 après le remplacement d'un pod (2026-09-12).* (Le **Update** suivant supprime à nouveau `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- **NFS.** `enable_nfs = true` monte le partage NFS partagé sur `nfs_mount_path`
  (`/home/coder/data`). Il doit s'agir d'un vrai répertoire : `/opt/coder` est le binaire de Coder lui-même, un montage en sous-chemin empêche donc le conteneur de démarrer. Coder n'y écrit pas sauf si vous le lui demandez.
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-templates" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket ainsi que son contenu (`force_destroy` vaut true par défaut).
- Un montage ne constitue pas une sauvegarde de Coder : les utilisateurs, les templates et les enregistrements de workspace se trouvent uniquement dans la base de données (Lab 7).

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]   # the default
gcs_volumes     = []
enable_nfs      = false
```

Ceci supprime `gcs-$SERVICE-templates` et retire le montage.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver la base de données et les identifiants de Coder, comprendre comment le wrapper s'y connecte et faire pivoter le mot de passe automatiquement.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · comprendre comment l'entrypoint a choisi sa connexion · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Coder requiert PostgreSQL. (ex. 'POSTGRES_15') |
| `db_name` | `"coder"` | Oui | Nom de la base de données PostgreSQL pour Coder. (ex. 'coder') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"coder"` | Oui | Nom d'utilisateur de la base de données PostgreSQL pour Coder. (ex. 'coder') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex., 90) |

**Ce qui s'applique ici.** Le socle nomme la base de données et son utilisateur d'après `$SERVICE`
(les tirets deviennent des underscores) et les injecte en tant que `DB_NAME` et `DB_USER`. **`db_name` et
`db_user` (par défaut `coder`) ne renomment rien** ; l'entrypoint se replie sur `coder` uniquement si ces variables sont absentes, ce qui n'arrive jamais. `database_type` doit rester une valeur PostgreSQL : le formulaire propose également `NONE` et marque le champ comme sûr pour les mises à jour, mais Coder ne peut pas s'exécuter sans PostgreSQL. `database_password_length` n'est pas sûr pour les mises à jour (voir *Points d'attention*).

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute le job de rotation, le service de répartition (dispatcher), le déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The names Coder was given, and how it connected
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep "PG host"
```

Attendez-vous à voir `DB_HOST = /cloudsql/<project>:<region>:<instance>` (le socket), `DB_IP = <private IP>`
et `PG host: <private IP> (sslmode=require)` de l'entrypoint — le socket est monté, mais Coder
utilise l'adresse IP avec TLS.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à voir `=== Rotation complete. New=… Old=… ===` et une nouvelle version `ENABLED` avec la précédente
`DISABLED`. Le Coder en cours d'exécution a lu son mot de passe au démarrage ; forcez une nouvelle instance avec un **Update** inoffensif (par ex. `environment_variables = { ROTATION_CHECK = "1" }`), puis :

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SERVICE_URL/api/v2/users/login" \
  -H 'Content-Type: application/json' -d '{"email":"<owner-email>","password":"<owner-password>"}'   # 201
```

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **Forcer une nouvelle révision peu après une rotation.** Jusqu'à son démarrage, l'instance en cours d'exécution conserve l'ancien mot de passe, et toute nouvelle connexion à la base de données qu'elle ouvrira sera refusée. *Déduit de la manière dont le mot de passe parvient à Coder ; non mesuré.*
- **`database_password_length` rompt la connexion en cas de modification sur un déploiement en cours d'exécution.** Il écrit un nouveau
  mot de passe dans Secret Manager alors que la base de données conserve l'ancien. Pour rétablir la situation, réexécutez le job idempotent `db-init`, qui réinitialise le mot de passe du rôle à partir du secret :
  `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`.
- **Ne modifiez pas `database_type`** sur un déploiement en cours d'exécution, quoi que le formulaire autorise.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrents autour de Coder sans perdre le job
> essentiel `db-init` du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié qui vérifie la santé de Coder · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des Cloud Run jobs exécutés lors du déploiement pour initialiser Coder. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes pour la maintenance de Coder. |

La configuration de Coder fournit un job d'initialisation, `db-init`. Vos propres jobs s'exécutent à côté. Dans ce module, la propriété `execute_on_apply` d'un job a pour valeur par défaut
`false`, pensez donc à la définir explicitement.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Runs after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "health-check", schedule = "*/30 * * * *", image = "curlimages/curl:8.10.1"
  # a literal URL: Cloud Run does not expand $(VAR); -f fails the job on an HTTP error
  args = ["-fsS", "<your-service-url>/healthz/"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-health-check` ainsi que le déclencheur du planificateur (scheduler), et exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-db-init\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)" | grep "\[db-init\]"    # … initialized successfully.
gcloud scheduler jobs describe "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT"
gcloud run jobs executions list --job="$SERVICE-health-check" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.failedCount)"
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
journal `db-init` se termine par `[db-init] Coder database initialized successfully.`, le planificateur est
`ENABLED` avec votre expression cron, et l'exécution manuelle a réussi.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Pointez le job cron vers `/healthz` (sans slash final) et exécutez-le : il échoue sur l'erreur 404
  du front-end, ce qui explique pourquoi le slash a son importance.

#### Points de vigilance {#watch-out-for-11}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- `script_path` est résolu par rapport au répertoire du socle, d'où la forme
  `../Coder_Common/…` ci-dessus.
- `db-init` attend la base de données dans une boucle infinie ; seule la valeur `timeout_seconds` (600) du job l'arrête si l'instance est injoignable.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Le `db-init` par défaut du module revient ; vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de Coder, configurer un test de disponibilité qui vous alerte sur un chemin réellement sollicité par le front-end auprès de Coder, et ajouter votre propre alerte sur métrique.

**Ce que vous allez faire :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/healthz/` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) pour Cloud Run. Le démarrage de Coder est lent en raison de la migration du schéma. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine le moment où le conteneur est prêt à recevoir du trafic après son démarrage. Le démarrage de Coder est lent en raison de la migration du schéma lors du premier lancement. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échec pendant failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Les sondes en direct proviennent de `startup_probe` et `liveness_probe`**, toutes deux en HTTP sur `/healthz` :
démarrage après 60 s, toutes les 15 s, jusqu'à 30 échecs (environ huit minutes, ce qui laisse de la marge pour les migrations du premier lancement) ; vivacité après 60 s, toutes les 30 s, 3 échecs. Les sondes atteignent directement le conteneur, de sorte que `/healthz` fonctionne pour elles. `startup_probe_config` et `health_check_config` sont transférées, mais le module socle utilise plutôt les sondes de la configuration de l'application, et la valeur `readiness_probe` de la configuration de Coder n'est lue par aucun élément sur Cloud Run.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/healthz/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "coder-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`min_instance_count` est à 1 et l'ingress est `all`, le test de disponibilité est donc créé.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Résultat attendu : la sonde de vivacité affiche `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/healthz/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-coder-request-volume`. Dans la Console, **Monitoring → Uptime checks** (tests de disponibilité) indique que le test est réussi en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision.

#### Points de vigilance {#watch-out-for-12}

- **Ne pointez pas un test de disponibilité vers `/healthz`** (pas de barre oblique) : via l'URL publique, cela renvoie indéfiniment 404 alors que le service est sain (enregistrement du 15-08-2026).
- Ne réduisez pas trop le budget d'échec de la sonde de démarrage (startup probe) : une version avec des migrations peut prendre plusieurs minutes avant que `/healthz` ne réponde.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), configurez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte. Les connexions de longue durée des agents et des terminaux font gonfler les chiffres de latence.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis et l'impact de la configuration d'un mot de passe.

**Ce que vous allez faire :** lire les variables Redis injectées · changer le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis. N'est PAS requis par Coder — le plan de contrôle est sans état (stateless) et stocke tout son état (y compris les sessions et la file d'attente de build) dans PostgreSQL. Désactivé par défaut. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis. **Coder en fait partie** : il conserve ses sessions et sa file d'attente de build dans PostgreSQL, ce lab démontre donc uniquement ce que le socle injecte ; annulez immédiatement après.

#### Rétablir {#revert-13}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` revient et le secret d'authentification est supprimé.

---


### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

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

1. **Inspectez le service et ses révisions** (chaque déploiement crée une
   révision immuable ; le trafic bascule vers la plus récente en bonne santé) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Montez en charge verticalement, et non horizontalement** (Scale up, not out), en modifiant le CPU et la mémoire via **Update** (Mettre à jour) sur la page des détails du déploiement — le module gère la spécification du service, une modification manuelle de `gcloud` serait donc annulée lors du apply suivant. Conservez exactement une instance (Lab 4).

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** (Mettre à jour) sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée, migrant la base de données au démarrage. Effectuez une sauvegarde au préalable. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez le job de base de données** lorsque les identifiants et la base de données divergent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`. Il est idempotent et réinitialise le mot de passe du rôle.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** pour inspection. L'instance partagée n'a généralement qu'une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur nommés d'après `$SERVICE` avec des underscores, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Lecture seule : Coder possède son propre schéma.

8. **Attention aux quotas régionaux.** Un service always-on (toujours actif) mobilise le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la mise à l'échelle (scale down) avec `min_instance_count = 0` via **Update** si nécessaire ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro réplica tout en continuant à signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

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

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre de réplicas (comportement de mise à l'échelle) et l'utilisation du CPU et de la mémoire. Le module crée des règles d'alerte sur le CPU et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins un réplica chaud tout en étant accessible publiquement (Lab 14) ; vérifiez qu'il est au vert dans Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs pour détecter les erreurs de démarrage, et assurez-vous que les variables d'environnement et les secrets ont bien été résolus. Une modification de `container_port` ou de `container_image_source = "prebuilt"` empêche la révision de servir Coder correctement tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Blocage du démarrage sur la base de données :** lisez d'abord les lignes `[cloud-entrypoint]` — elles indiquent l'hôte et `sslmode` fournis à Coder. `password authentication failed` après un apply qui a touché `database_password_length` ou une rotation signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-init` et démarrez une nouvelle révision.
- **404 sur `/healthz` :** attendu via l'URL publique ; utilisez `/healthz/` (tâche 2). Autres 404 : lisez le titre de la page — `404 Page not found` correspond à l'ingress interne, la page `Error 404 (Not Found)!!1` de Google à une liaison `run.invoker` manquante.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle en échec :
  ```bash
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  gcloud logging read "resource.labels.job_name=\"$SERVICE-db-init\"" --project="$PROJECT" --limit=50 --format="value(textPayload)"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus (lab 13).
- **La CLI ou les agents ne se connectent pas, mais l'UI fonctionne :** vérifiez `CODER_ACCESS_URL` enregistré par le point d'entrée. Derrière Cloud Armor, il doit s'agir du nom d'hôte de l'équilibreur de charge (lab 10) ; avec un ingress interne ou IAP, les agents externes ne peuvent pas l'atteindre du tout (lab 5).
- **Les sessions de terminal se coupent au bout de cinq minutes :** Cloud Run termine les requêtes, y compris les connexions de longue durée, à `timeout_seconds` (300 par défaut). Vous pouvez l'augmenter (lab 4), mais après une mise à jour, vos workspaces ouverts seront alors injoignables pendant ce laps de temps.
- **Un workspace ne se connecte jamais :** consultez ses logs pour y trouver `failed to download coder agent`. Sur Cloud Run, l'image du workspace a besoin de `curl` (consultez le guide du module).
- **Un workspace indique « connected » après une mise à jour, mais son terminal reste vide :** patientez jusqu'à `timeout_seconds`.
- **Une deuxième instance est apparue :** `max_instance_count` a été augmenté ou le trafic est réparti ; le mode multi-réplica de Coder nécessite une licence (lab 4).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Le build ou la mise en miroir de l'image a échoué :** consultez l'historique de Cloud Build pour voir le log du build en échec sous Cloud Build → History. Un tag sans le préfixe `v` n'existe pas en amont (lab 3).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges
propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de Coder (chaque enregistrement d'utilisateur, de template et de workspace), les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici. **Les workspaces créés par vos templates** (VM, disques) ne sont pas des ressources du module : supprimez-les de Coder avant de supprimer le déploiement, ou retirez-les manuellement par la suite.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `coder-lab-marker` que vous avez créé | `gcloud secrets delete coder-lab-marker --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Coder pour les tâches 3 à 6 {#coder-specific-notes-for-tasks-36}

- **L'état est dans PostgreSQL.** Les utilisateurs, les templates, les enregistrements de workspaces et les clés de signature propres à Coder se trouvent dans la base de données ; le conteneur ne contient rien de persistant. L'export de la base de données (lab 7) constitue la sauvegarde.
- **Une seule instance.** Conservez `min = max = 1` et évitez les divisions de trafic prolongées : l'utilisation de plusieurs serveurs Coder correspond au mode haute disponibilité soumis à licence (mesuré le 12/09/2026).
- **L'URL annoncée.** `CODER_ACCESS_URL` suit l'URL `run.app` sauf si vous la définissez explicitement. Modifiez-la chaque fois que des utilisateurs ou des agents accèdent à Coder par une autre adresse (lab 10).
- **Les workspaces vous appartiennent.** Le module ne provisionne aucune infrastructure de workspace et n'accorde aucun rôle supplémentaire au compte d'exécution à cet effet ; les templates apportent leur propre cible et leurs propres identifiants. Rien concernant la création d'un workspace n'a été testé.
- **Mises à niveau.** Éinglez `application_version` (un tag préfixé par `v`) et avancez uniquement dans le sens des versions ; effectuez d'abord une sauvegarde. `latest` reconstruit toujours `v2.24.1`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

**Sur Coder, nombre d'entre eux sont déclarés mais ne sont jamais transmis au socle, et n'ont donc aucun effet :**
`binauthz_evaluation_mode`, `max_revisions_to_retain`, `service_url_env_var_name`, les trois champs
`elasticsearch_*` (Coder n'intègre pas Elasticsearch), `application_display_name`
et `application_description` (utilisez `display_name` et `description`, lab 3),
`container_build_config`, `additional_services`, `additional_containers`,
`module_writable_secret_ids`, `network_name`, `prereq_subnet_cidr_override`, `nfs_volume_name`,
`sql_instance_name`, `sql_instance_base_name`, `application_database_name`,
`application_database_user`, `enable_postgres_extensions`, `postgres_extensions`,
`enable_mysql_plugins`, `mysql_plugins` et `job_execution_wait_timeout`. Les champs
`db_*_env_var_name` sont transférés et ajoutent des alias à côté de `DB_HOST`/`DB_USER`/`DB_NAME`/`DB_PORT` ;
Coder n'en a pas besoin, car son point d'entrée lit les noms canoniques.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | `""` | Oui | Point de terminaison HTTP Elasticsearch pour la recherche en texte intégral de Coder. Définissez-le sur la sortie elasticsearch_endpoint provenant d'Elasticsearch_GKE (par ex., 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `elasticsearch_password_secret` | `""` | Oui | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant qu'elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté sous forme de ELASTICSEARCH_PASSWORD et le socle accorde au compte de service de la charge de travail le rôle secretAccessor. Laissez vide pour un cluster non authentifié. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle sidecar tel qu'un Redis, un worker ou un proxy dédié). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod, ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). Le conteneur principal (proxy d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume Cloud Run utilisé pour le montage NFS. À surcharger lorsqu'un déploiement nécessite un second partage NFS avec un nom de volume distinct. (ex. : 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | `"crappdb"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application sous forme de variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_db') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par souci de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Yes | Nom d'utilisateur de la base de données créé pour l'application. Injecté dans l'application sous forme de variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_user') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) déduisent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par souci de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés à partir de la configuration du module d'application lors d'un appel depuis un wrapper. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation des plugins MySQL listés dans mysql_plugins une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de MySQL. Utilisé uniquement pour la validation des entrées. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Borne les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez cette valeur au moins sur le produit du temps d'attente du job par ses tentatives (max_retries + 1), plus une marge. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Coder sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Application Identity | Définir le nom d'affichage et la description du service, épingler `application_version` et tracer la nouvelle image ainsi que la révision qu'elle produit |
| Lab 4 — Runtime & Scaling | Dimensionner le plan de contrôle de Coder, maintenir en vie ses connexions de provisioner et d'agent, et comprendre pourquoi il reste sur une seule instance |
| Lab 5 — Ingress, VPC & IAP | Contrôler qui peut accéder à l'URL `run.app` et ajouter une authentification Google en amont de Coder |
| Lab 6 — Environment Variables & Secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement d'une variable nommée selon un identifiant vers Secret Manager, et découvrir quelles variables `CODER_*` le wrapper définit |
| Lab 7 — Backup & Maintenance | Reprogrammez la sauvegarde de la base de données, lancez-en une à la demande et identifiez le fichier lu par une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Custom Initialisation & SQL | Stocker des scripts SQL ordonnés dans le bucket de réserve du module et demander au module de les exécuter sur la base de données de Coder |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placer un équilibreur de charge HTTPS global et un WAF devant Coder sur un domaine nip.io ou personnalisé, et y pointer `CODER_ACCESS_URL` |
| Lab 11 — Cloud Storage & NFS | Ajoutez un bucket et un point de montage GCS Fuse, et prouvez que l'état de Coder survit à un redémarrage car il réside dans PostgreSQL |
| Lab 12 — Database Backend | Trouvez la base de données et les identifiants de Coder, observez le fonctionnement du connecteur (wrapper) et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs & Scheduled Tasks | Ajoutez votre propre job après le job intégré `db-init` et ajoutez un test de santé planifié |
| Lab 14 — Observability & Health | Ajustez les sondes de Coder, créez un test de disponibilité sur `/healthz/` et une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir exactement quelles variables Redis le module injecte, et comment la définition de `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
