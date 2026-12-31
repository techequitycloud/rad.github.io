---
title: "WordPress sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez WordPress sur Cloud Run dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Wordpress_CloudRun.md @ ce7fdd13 sha256:3dcfe79ea676 -->

# WordPress sur Cloud Run — Guide de lab {#wordpress-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Wordpress_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, dont la majeure partie à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 7 à 8 heures.

WordPress est la plateforme de publication open source qui fait tourner une grande partie du Web. Le module **WordPress on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) exécutant Apache et PHP 8.4, adossé à **Cloud SQL for MySQL**, avec `wp-content` (thèmes, extensions et fichiers téléversés) sur le partage NFS partagé pour qu'il survive aux redémarrages, et le serveur Redis sur l'hôte NFS disponible pour un cache d'objets. Il s'agit d'une fine enveloppe (wrapper) : les éléments spécifiques à WordPress (une image personnalisée qui télécharge la version de WordPress désignée par `application_version`, les limites PHP qui y sont intégrées, le job `db-init`, ainsi qu'un mot de passe d'installation et huit clés d'authentification et sels dans Secret Manager) proviennent de la configuration partagée de l'application WordPress, et tout le reste — mise en réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du module socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non l'éditeur de WordPress. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris le programme d'installation de WordPress. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer WordPress avec les valeurs par défaut, exécuter le programme d'installation et trouver toutes les ressources qu'il a créées | 30–40 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter WordPress sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Barrière (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, supprimer les démarrages à froid (cold starts) et répartir le trafic entre les réplicas | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de WordPress | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande, voir ce qu'elle contient et parcourir une restauration | 20–30 min | Faible | Un dump de votre choix à restaurer (optionnel) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts MySQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données WordPress | 20–30 min | Non | Téléverser deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN en amont de WordPress, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un point de montage GCS Fuse, et prouver que les médias téléversés survivent à un redémarrage | 25 min | Petit | Options CMEK : un anneau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données MySQL et les identifiants de WordPress, ajouter des alias de variables d'environnement et exécuter une rotation de mot de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation enchaîné et un job planifié qui exécute WP-Cron | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de WordPress, créer un test de disponibilité (uptime check) et une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte, et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer WordPress depuis la plateforme RAD, finaliser le programme d'installation et localiser chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si cela existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1). WordPress a besoin d'une instance **MySQL** : sur un socle `Services_GCP` partagé, cela signifie une instance déployée avec `create_mysql = true`.
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **WordPress (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme compile l'image WordPress, crée les secrets du mot de passe d'installation et des clés d'authentification, exécute le job `db-init` (lequel crée la base de données MySQL et l'utilisateur), puis démarre le service. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et la compilation de l'image monopolisent la majeure partie du temps ; ces deux étapes sont ignorées lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~wordpress" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" \
     --filter="databaseVersion~MYSQL" --format="value(name)" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "MySQL: $SQL_INSTANCE"
   ```

La base de référence avec les valeurs par défaut : 1 vCPU / 2 GiB, mise à l'échelle à zéro (`min_instance_count = 0`), une seule instance au maximum, facturation du processeur basée sur les requêtes, NFS activé et monté sur `/var/www/html/wp-content`, Redis activé (servi depuis le serveur NFS), limites PHP `memory_limit = 512M` et `upload_max_filesize = post_max_size = 64M`, ainsi qu'un bucket `gcs-$SERVICE-data`, en plus du bucket de sauvegardes `gcs-$SERVICE-backups`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service est actif. Un WordPress fraîchement installé redirige chaque page vers son programme d'installation :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$SERVICE_URL/"
   # expect: 302 $SERVICE_URL/wp-admin/install.php
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/wp-admin/install.php"   # 200
   ```

2. Ouvrez `$SERVICE_URL/wp-admin/install.php` dans un navigateur. La page demande d'abord le **mot de passe de configuration** (**setup password**), que seules
   les personnes ayant accès aux secrets du projet peuvent lire :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" --secret="$(gcloud secrets list \
     --project="$PROJECT" --filter='name~wordpress AND name~setup-password' --format='value(name)' --limit=1)"
   ```

   Choisissez ensuite une langue, puis saisissez le titre du site, un nom d'utilisateur administrateur, un mot de passe fort et une adresse
   e-mail. Il n'y a **aucun administrateur précréé** : quiconque dispose du mot de passe de configuration et termine le programme d'installation devient propriétaire du site.

3. Après *Success!*, connectez-vous sur `$SERVICE_URL/wp-login.php` et vérifiez que le titre du site est servi
   depuis MySQL :

   ```bash
   curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
   ```

4. Vérifiez ce que le câblage de démarrage a fourni à WordPress :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_NAME','DB_USER','DB_PASSWORD','CLOUDRUN_SERVICE_URL','WP_REDIS_HOST','ENABLE_REDIS')})"
   ```

   Attendu : `DB_HOST = /cloudsql/<project>:<region>:<instance>` (le socket Cloud SQL, et non une IP) ;
   `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le module socle (et non `wp`) ;
   `DB_PASSWORD` est une référence de secret ; `CLOUDRUN_SERVICE_URL` est l'URL du service, que
   WordPress utilise comme adresse de son site (`WP_HOME`) ; et `WP_REDIS_HOST = $(REDIS_HOST)`, que le
   script de démarrage du conteneur remplace par l'adresse du serveur NFS.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> WordPress avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant destinataires pour les alertes et notifications de surveillance. (ex. : ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Yes | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. À utiliser pour appliquer des politiques de marquage organisationnelles telles que le centre de coûts, l'environnement ou l'équipe propriétaire. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "web" } # lowercase keys/values
dedicated_service_account_id = "wordpress-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: wordpress-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~wordpress-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-wp-uploads" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# WordPress still works under the new identity (key secrets, DB and NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez
  cette opération lors d'une période creuse. Le vider ramène WordPress sur le compte partagé.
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


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"wordpress"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (ex. : 'wordpress', 'wordpress-prod') |
| `display_name` | `"Wordpress"` | Oui | Nom convivial de l'application. Affiché dans l'interface utilisateur de la plateforme, la console Cloud Run et les tableaux de bord de surveillance. (ex. : 'Wordpress', 'Wordpress Production') |
| `description` | `"Wordpress CMS on Cloud Run"` | Oui | Brève description de l'objet de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme. (ex. : 'Wordpress CMS on Cloud Run') Non affiché dans le formulaire : ce paramètre n'a aucun effet et n'est affiché nulle part. |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image du conteneur et utilisé pour le suivi des déploiements. Incrémentez cette valeur pour déclencher un nouveau build d'image et une nouvelle révision. (ex. : 'latest', '6.5', '6.4.3') |
| `php_memory_limit` | `"512M"` | Oui | Limite de mémoire PHP appliquée au conteneur WordPress. À augmenter pour les sites utilisant de nombreux plugins ou disposant de bibliothèques multimédias volumineuses. Doit être spécifiée avec un suffixe d'unité. (ex. : '512M', '256M', '1G') |
| `upload_max_filesize` | `"64M"` | Oui | Taille maximale d'un fichier unique pouvant être téléchargé via la bibliothèque multimédia WordPress ou l'installateur de plugins. Doit être égale ou inférieure à post_max_size. (ex. : '64M', '128M') |
| `post_max_size` | `"64M"` | Oui | Taille maximale des données POST acceptées par PHP. Doit être supérieure ou égale à upload_max_filesize pour autoriser le téléchargement de fichiers volumineux. (ex. : '64M', '128M') |

#### Étape 1 — Configurer {#step-1--configure-1}

Lisez d'abord la version (release) sur laquelle tourne la référence (baseline), afin de fixer (pin) celle-ci sans changer autre chose que le tag :

```bash
curl -s "$SERVICE_URL/" | grep -o 'content="WordPress [0-9.]*"'    # e.g. content="WordPress 7.2"
```

Utilisez ce numéro ci-dessous. **Ne fixez jamais de version (release) plus ancienne que celle en cours d'exécution** : WordPress ne peut pas
rétrograder son schéma de base de données.


```hcl
display_name        = "WordPress (lab)"                 # free text, safe to change any time
description         = "WordPress module lab walkthrough"
application_version = "7.2"                             # the exact release the site already runs (see below)
php_memory_limit    = "768M"                            # baked into php.ini at build time
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/wordpress:7.2 (or @sha256 digest of it)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 7.2

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Le site répond toujours à `curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"` avec le titre de
votre site — la base de données et `wp-content` survivent à une nouvelle révision. WordPress peut demander à un administrateur
de **Mettre à jour la base de données WordPress** (**Update WordPress Database**) lors de la première connexion après un changement de version ; il s'agit de la mise à niveau
du schéma propre à WordPress, et non d'une erreur de déploiement.

Vérifiez la limite PHP à l'intérieur de la nouvelle image. Cloud Run ne dispose pas de shell, vous pouvez donc interroger PHP via un job ponctuel sur la même image, ou tout simplement télécharger un fichier plus volumineux que l'ancienne limite dans **Médias → Ajouter** (**Media → Add New**, l'écran de téléchargement indique la taille maximale, qui suit `upload_max_filesize`).

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et relancez un apply : `latest` installe la version (release) avec laquelle le module est testé (7.2), mais le tag d'image ne l'indique pas. Lisez plutôt le **digest** de l'image dans la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche pas d'avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; un changement crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant les anciens orphelins ou en les détruisant.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Rétablissez `display_name` et `description` à leurs valeurs par défaut et configurez `php_memory_limit = "512M"`. Laissez `application_version` sur la version (release) exacte (revenir à `latest` déclenche un autre build), ou remettez-la si vous préférez ; WordPress ne prenant pas en charge la rétrogradation de son schéma de base de données, ne définissez pas de version (release) exacte plus *ancienne* que celle qui s'exécutait.

---

**Noms et paramètres propres à WordPress dans ce groupe.** Ce module nomme le nom d'affichage
`display_name` et la description `description` (le `application_display_name`
et le `application_description` du module socle) ; le wrapper les transmet directement. `application_version`
est la version (release) de WordPress que l'image télécharge depuis wordpress.org (une version exacte telle que `7.2` ;
`latest` installe la version avec laquelle le module est testé). Les trois paramètres PHP — `php_memory_limit`, `upload_max_filesize` et
`post_max_size` — sont des **arguments de build** (**build arguments**) : ils sont inscrits dans `php.ini` lors de la
compilation de l'image, de sorte que la modification de l'un d'eux reconstruit l'image et génère une nouvelle révision (environ 5 minutes).
Maintenez `post_max_size` à ou au-dessus de `upload_max_filesize`, sous peine de voir les téléchargements volumineux échouer avec une
erreur vide. Lors du test du module, `php_memory_limit = "768M"` a produit une nouvelle image et une nouvelle révision
`00003` sur le nouveau digest.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement WordPress, supprimer les démarrages à froid (cold starts) et déployer en toute sécurité avec
> la répartition du trafic.

**Vous allez :** augmenter le processeur/la mémoire · passer à un processeur toujours alloué et à une instance chaude · autoriser une
deuxième instance · étiqueter et répartir le trafic entre les révisions · voir quels champs d'exécution sont actifs.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` avec un processeur toujours alloué facture
une instance 24h/24 (environ 40 $ US supplémentaires par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure sous-jacente (secrets, stockage, IAM) sans déployer le conteneur de l'application WordPress. Utile pour les déploiements par étapes ou les workflows axés d'abord sur l'infrastructure. |
| `container_image_source` | `"custom"` | Yes | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante depuis un registre, ou 'custom' pour compiler une image WordPress modifiée à partir des sources à l'aide de Cloud Build. La valeur par défaut est 'custom' pour permettre la personnalisation de WordPress via un Dockerfile. (ex. : 'prebuilt' ou 'custom') |
| `container_image` | `""` | Yes | URI complète de l'image de conteneur à déployer sur Cloud Run. Laissez vide lorsque container_image_source est défini sur 'custom' pour utiliser le résultat de Cloud Build. Remplacez-la par l'URI d'une image WordPress pré-construite lorsque container_image_source est défini sur 'prebuilt'. (ex. : 'wordpress:latest', 'us-docker.pkg.dev/my-project/my-repo/wordpress:6.5') |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (ex. : '1000m' = 1 vCPU). WordPress avec MySQL nécessite un minimum de 1 vCPU ; augmentez cette valeur pour les sites à fort trafic ou ceux effectuant des traitements lourds de plugins. (ex. : '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi. WordPress avec PHP 8.x nécessite un minimum de 512Mi ; 2Gi sont recommandés pour les sites de production dotés de plugins de mise en cache et de bibliothèques multimédias importantes. (ex. : '2Gi', '4Gi') |
| `min_instance_count` | `0` | Yes | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité en permanence. Définissez cette valeur sur 1 pour garantir que WordPress soit toujours disponible sans délai de démarrage à froid (cold start). Définissez-la sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero) afin de réaliser des économies dans les environnements hors production. (ex. : 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Pour WordPress, limitez à 1 à moins que l'affinité de session et le stockage NFS partagé ne soient configurés pour prendre en charge les déploiements multi-instances. (ex. : 1) |
| `container_port` | `80` | Yes | Port TCP sur lequel l'application WordPress écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. WordPress s'exécute sur Apache, dont le port par défaut est 80. (ex. : 80) |
| `container_resources` | `null` | Yes | Limites structurées des ressources CPU et mémoire pour le conteneur. Lorsqu'il est défini, ce paramètre prévaut sur cpu_limit et memory_limit. Utile pour spécifier des requêtes de ressources en plus des limites afin d'obtenir un placement plus précis. Laissez à null pour utiliser directement cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "2Gi" }. |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté lors du plan. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes que Cloud Run autorise pour l'exécution d'une requête unique avant de renvoyer un délai d'attente (timeout) 504. Augmentez cette valeur pour les opérations WordPress de longue durée telles que les installations de plugins, les mises à jour de thèmes ou les importations de médias volumineux. Plage valide : 0–3600. (ex. : 300) |
| `enable_cloudsql_volume` | `true` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix (au chemin cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL MySQL. Requis lorsque WordPress se connecte à Cloud SQL via un chemin de socket. Ne désactivez cette option qu'en cas de connexion par TCP avec une IP directe. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration avancée de Cloud Run non exposée en tant d'attribut Terraform de premier niveau. (par ex. &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource de service Cloud Run. S'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts par service ou le regroupement opérationnel (par ex., &#123; category = "production", tier = "cms" }). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix de Cloud SQL Auth Proxy est monté. La configuration de la base de données de l'application doit référencer ce chemin lors de l'utilisation de connexions par socket. Utilisé uniquement lorsque enable_cloudsql_volume est à true (ex. : '/cloudsql'). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (valeur par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 en clair lorsque l'application le prend en charge (ex. : 'http1' ou 'h2c'). |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages dans les environnements de production. Désactivez uniquement si l'image est déjà disponible dans un registre privé. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour des déploiements canari (canary) ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la révision la plus récente. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster page builds under heavy plugins
memory_limit         = "4Gi"     # room for more concurrent PHP requests at memory_limit 512M each
cpu_always_allocated = true      # exercised here; WordPress itself has no background loop (see below)
min_instance_count   = 1         # no cold starts
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600       # long imports and plugin updates
service_labels       = { tier = "web" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '2'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre libellé et
votre annotation. Confirmez ensuite qu'une instance reste chaude : attendez 20 minutes sans trafic et chronométrez une requête —
elle devrait répondre en largement moins d'une seconde au lieu de subir un démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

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

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ;
  chaque balise obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, entraînent l'échec du plan.
- **CPU basé sur les requêtes avec une instance chaude.** Définissez `cpu_always_allocated = false` mais conservez
  `min_instance_count = 1`. Pour WordPress, cela n'a aucun coût notable, c'est pourquoi il s'agit de la
  valeur par défaut : WordPress exécute ses tâches planifiées (WP-Cron : articles planifiés, jobs de plugins) *au sein*
  des requêtes de page, et non sur un thread en arrière-plan. Le piège est l'inverse : à
  `min_instance_count = 0` sans aucun visiteur, rien ne déclenche WP-Cron, si bien qu'un article planifié pour
  03:00 ne sera publié qu'à l'arrivée du prochain visiteur. Le lab 13 ajoute un job planifié qui appelle WP-Cron
  selon une minuterie à la place.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- Dimensionnez `memory_limit` par rapport à la limite propre de PHP : chaque requête concurrente peut utiliser jusqu'à
  `php_memory_limit` (512M par défaut, lab 3), donc 2 GiB gèrent environ trois requêtes lourdes
  simultanément avant que Cloud Run ne tue le conteneur pour dépassement de mémoire. La v2 (gen2) refuse toute valeur inférieure à 512Mi.
- `container_port` doit rester à 80 — Apache y écoute.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible ; revenir à 0 supprime le test de disponibilité.
- Augmenter `max_instance_count` au-delà de 1 ne pose aucun risque pour WordPress : `wp-content` se trouve sur le partage
  NFS partagé, les sessions sont des cookies signés avec les clés de Secret Manager, et chaque instance utilise la
  même base de données. Les plugins qui écrivent sur le disque local en dehors de `wp-content` constituent l'exception.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "2Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et arrête la facturation continue (always-on).

---


---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de WordPress et exiger une
> connexion Google avant que quiconque ne puisse voir le site.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé au dernier choix lorsque Cloud Armor/CDN est activé (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application WordPress. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge (load balancer) requis. Utile pour restreindre l'accès à wp-admin aux seuls utilisateurs autorisés. Lorsque cette option est activée, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'group:name@example.com'. Préférable aux utilisateurs individuels pour la gestion des accès au niveau d'une équipe. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque l'IAP est activé. (par ex., ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/wp-login.php` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède au site WordPress.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Filets de sécurité, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne soit modifié. C'est intentionnel : activer IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait WordPress inaccessible à
  quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de WordPress (mises à jour des plugins et du noyau, SMTP)
  via Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = entrée (ingress) interne ;
  la page `Error 404 (Not Found)!!1` de Google = autorisation d'invocation manquante ; la page 404 personnalisée de WordPress =
  chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une authentification en amont de WordPress, ce qui convient à un intranet ou à un site de staging, et non à un
  blog public : chaque visiteur doit disposer d'une identité Google autorisée. Les rédacteurs se connectent toujours à
  WordPress derrière cette protection.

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


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour les configurations WordPress non sensibles telles que les paramètres PHP, les indicateurs de fonctionnalités (feature flags) ou les points de terminaison (endpoints) d'API. Pour les valeurs sensibles telles que les mots de passe de base de données ou les clés d'authentification, utilisez secret_environment_variables à la place. (ex. : &#123; WORDPRESS_DEBUG = "false", WP_MEMORY_LIMIT = "512M" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution (runtime) ; le texte en clair n'est jamais stocké dans l'état Terraform (state). (par ex., &#123; WORDPRESS_DB_PASSWORD = "wp-db-password", WORDPRESS_AUTH_KEY = "wp-auth-key" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes, après la création ou la mise à jour d'un secret, avant de procéder aux opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. Augmentez cette valeur si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0 à 300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation limitant l'emplacement) :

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

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de WordPress, en exécuter une à la demande, voir exactement ce que contient
> une sauvegarde et savoir en restaurer une.

**Vous allez :** modifier la planification et la conservation des sauvegardes · exécuter une sauvegarde à la demande et ouvrir
l'archive · parcourir (ou exécuter) une restauration.
**Temps :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** une
restauration nécessite un fichier pré-déposé dans `gs://gcs-$SERVICE-backups/`. WordPress ne propose aucun dump de validation,
l'étape de restauration utilise donc une sauvegarde effectuée dans ce lab, et elle **restaure par-dessus la
base de données active**.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données et de NFS s'exécute. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'importation de base de données lors du déploiement. Lorsqu'elle est définie sur true, le module exécute un job Cloud Run pour restaurer le fichier de sauvegarde spécifié par backup_file à partir de la source définie par backup_source. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' pour importer depuis un identifiant de fichier Google Drive. GCS est recommandé en production pour de meilleures sécurité et performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'identifiant de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension du fichier (GCS uniquement). Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true (par ex., 'sql', 'gz', 'tar', 'auto') |

**`backup_uri` ne fait rien.** Ce module possède également un champ `backup_uri` qui demande une URI 
`gs://` complète. Aucun des wrappers WordPress ne la transmet, sa valeur n'est donc jamais utilisée ; l'importation lit
uniquement `backup_file`, un nom de fichier simple situé dans le bucket de sauvegardes du module.

#### Étape 1 — Configurer {#step-1--configure-5}

Modifiez d'abord uniquement le planning et la rétention, puis effectuez une sauvegarde :

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Modifie en place le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (environ 1 minute) ; le service n'est pas touché.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" \
  --format="table(name.basename(),schedule,state)" | grep "$SERVICE"     # …-backup-schedule  30 4 * * *  ENABLED
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file (it is written under backups/, so list recursively)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -r -l "gs://gcs-$SERVICE-backups/"
```

Téléchargez la plus récente archive et examinez son contenu :

```bash
LATEST=$(gcloud storage ls -r "gs://gcs-$SERVICE-backups/backups/" | grep tar.gz | sort | tail -1)
gcloud storage cp "$LATEST" ./wp-backup.tar.gz
tar -tzf wp-backup.tar.gz | head -20
tar -xzOf wp-backup.tar.gz ./database.sql | grep -c "CREATE TABLE"      # 12 on a fresh site
```

Attendu — et c'est ce qu'a trouvé le test du module — une archive `.tar.gz` contenant **deux éléments** :
`database.sql`, un dump MySQL de chaque table `wp_*` (titre de votre site et utilisateur administrateur inclus), et
`nfs_files/`, une copie de `wp-content` (thèmes, plugins et fichiers téléchargés) provenant du partage NFS. Un site
WordPress a besoin des deux ; une sauvegarde de la base de données seule restaure des articles qui pointent vers des images manquantes.

**Restauration (optionnelle, déploiements de lab uniquement).** Copiez le nom de fichier de l'archive (la partie après
`backups/`) et effectuez une deuxième mise à jour :

```hcl
enable_backup_import = true                          # restore once during this apply
backup_source        = "gcs"
backup_file          = "backups/<archive-name>.tar.gz"
backup_format        = "tar.gz"
```

Le job d'importation charge `database.sql` dans la base de données de WordPress et recopie les fichiers sur
le partage. La restauration elle-même n'a pas été exécutée lors du test du module. Pour restaurer uniquement la base de données, pré-déposez plutôt un fichier `.sql` standard et définissez
`backup_format = "sql"`.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Déplacer un site : exportez un fichier `.sql` depuis un autre WordPress (Outils → un plugin de sauvegarde, ou
  `mysqldump`), envoyez-le sur `gs://gcs-$SERVICE-backups/` et restaurez-le comme décrit ci-dessus. Si l'autre
  site avait une adresse différente, WordPress dessert toujours l'URL propre de ce déploiement (définie
  à partir de l'URL du service, tâche 2), mais les liens dans les articles conservent l'ancienne adresse tant que vous ne les avez pas recherchés et remplacés.

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais d'elle-même les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"*, et la mise à jour échoue. Restaurez sur un nouveau site. Pour remplacer les données intentionnellement, accordez l'autorisation ponctuelle mentionnée par l'erreur ; tout ce qui a été enregistré depuis la sauvegarde sera alors perdu. Le même fichier n'est pas restauré deux fois : une note dans le bucket de sauvegardes l'en empêche. Définissez `enable_backup_import = false` une fois la restauration effectuée.
- `backup_file` est un chemin à l'intérieur du bucket de sauvegardes, et non un URI. Un nom incorrect fait échouer le job d'importation, et l'apply avec lui.
- Le bucket de sauvegardes est supprimé avec le déploiement. Copiez les archives que vous souhaitez conserver ailleurs avant la Tâche 6.
- Une importation qui échoue avec `Access denied for user` signifie généralement que le mot de passe de la base de données et le secret ont divergé (Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion GitHub Cloud Build v2 et un déclencheur (trigger) de push. Nécessite `github_repository_url` (vérification au moment du plan) et un jeton ou un jeton stocké existant. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. Pour le générer : GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Portées requises : repo, admin:repo_hook, workflow, read:user, user:email, read:org. Exclusif avec github_app_installation_id. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application Cloud Build GitHub, utilisé comme alternative à un Personal Access Token pour s'authentifier auprès de GitHub. Pour le trouver : GitHub Settings → Applications → Configure Google Cloud Build → copiez l'ID depuis l'URL (ex. .../installations/12345678). Exclusif avec github_token. Préféré pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD des déploiements Cloud Build directs vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Permet une livraison progressive contrôlée avec des approbations facultatives entre les étapes. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy déployant automatiquement sur dev ; procédez à la promotion vers staging et prod via la console Cloud ou 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et le service Cloud Run associé. Les noms d'étapes deviennent des noms de profils Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est à true. Pipeline par défaut : dev → staging → prod (prod requiert une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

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

**Mise à jour**. `enable_binary_authorization` n'est pas modifiable sans risque : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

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

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données WordPress dans le cadre d'un
> déploiement.

**Vous allez :** pré-déposer deux scripts MySQL interdépendants dans un bucket · les exécuter via le job
du module · prouver qu'ils ont été exécutés dans l'ordre, en tant qu'utilisateur de l'application, en observant le changement sur le site.
**Temps :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket pour les
scripts. Ce lab utilise le propre bucket de sauvegardes du module, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS sur la base de données de l'application après le provisionnement. Utile pour les migrations de bases de données WordPress, la création de tables personnalisées ou le chargement de données initiales. Configurez le bucket source et le chemin à l'aide de custom_sql_scripts_bucket et custom_sql_scripts_path. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root au lieu de l'utilisateur de la base de données de l'application. À n'activer que lorsque les scripts nécessitent des privilèges élevés tels que la création d'utilisateurs, l'installation de plugins ou la modification du schéma système MySQL. Utilisé uniquement lorsque enable_custom_sql_scripts est true. |
| `nfs_instance_name` | `""` | **Non** | Cible une VM NFS spécifique au lieu de l'auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** se trouvent également dans ce groupe sur WordPress. Ils
déterminent le serveur NFS qui héberge `wp-content` : une machine virtuelle existante désignée par son nom, ou le nom de base pour celle
que ce déploiement crée lorsqu'aucune n'est trouvée. Laissez les deux champs vides sur un socle `Services_GCP`,
qui fournit le serveur (et, sur celui-ci, Redis ; voir le Lab 21).

#### Étape 1 — Configurer {#step-1--configure-7}

Pré-déposez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre provoquerait un échec explicite.
Le second renomme également le site, ce qui vous permet de voir le résultat dans un navigateur :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id INT AUTO_INCREMENT PRIMARY KEY, note VARCHAR(100));\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\nUPDATE wp_options SET option_value = 'My Lab Site (sql)' WHERE option_name = 'blogname';\n" > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sql/"
custom_sql_scripts_use_root = false                     # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job `$SERVICE-custom-sql` (environ 2 à 3 minutes) ; l'apply échoue si
un script échoue.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=40 --format="value(textPayload)" | grep -E "Found|Executing|✓|✗|ERROR"
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
```

Attendez-vous à `Found 2 SQL script(s)`, `Executing scripts as application user: …`, puis
`01-create.sql` avant `02-insert.sql`, chacun suivi de `✓ Script … executed successfully` et
`=== All SQL Scripts Executed Successfully ===`. Le titre de la page commence désormais par
**My Lab Site (sql)**. Lors du test du module, le même `UPDATE` a renommé le site, visible sur `/`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-user.sql` avec `CREATE USER IF NOT EXISTS 'labreader'@'%' IDENTIFIED BY '<pw>';` et
  exécutez-le avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe
  vide n'exécuterait silencieusement rien).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` situé sous le préfixe est exécuté à chaque apply où le job s'exécute. Écrivez des scripts
  idempotents (`IF NOT EXISTS`, `UPDATE` plutôt que `INSERT` pour les paramètres).
- Les scripts s'exécutent sur les tables de production de WordPress. Ne modifiez `wp_options` que pour les valeurs que WordPress
  relit à chaque requête (comme `blogname`) ; les options sérialisées doivent être éditées dans WordPress.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket et le chemin ; faites un apply. Supprimez les fichiers
pré-déposés avec `gcloud storage rm "gs://gcs-$SERVICE-backups/sql/**"`, et renommez le site dans
**Paramètres → Général**. La table `lab_order` reste dans la base de données ; supprimez-la depuis Cloud SQL Studio
si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer WordPress derrière un équilibreur de charge HTTPS mondial avec un pare-feu applicatif web,
> un CDN facultatif et un nom d'hôte doté d'un certificat géré.

**Vous allez :** activer Cloud Armor (qui déploie l'équilibreur de charge et commute le trafic entrant) · accéder à
WordPress sur un nom d'hôte `nip.io` automatique · prouver que les probes XSS et d'injection SQL sont bloquées · activer le CDN.
**Temps :** 30 à 45 min (le provisionnement du certificat prend le plus clair du temps) · **Coût :** oui — une règle de transfert
globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor est à true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global pour mettre en cache les ressources statiques et les réponses API sur les emplacements de périphérie de Google. Réduit la latence pour les utilisateurs finaux et déleste le service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Sert de filet de sécurité — les images au-delà de ce nombre peuvent être supprimées par d'autres règles de nettoyage mais ne sont pas supprimées indépendamment. S'applique uniquement au référentiel créé de manière intégrée (inline) et est limité aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Lorsque défini sur true, supprime automatiquement les images de conteneur non étiquetées (couches orphelines et artefacts de build intermédiaires) du référentiel Artifact Registry créé de manière intégrée. N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. (ex. : true)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée. Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées du référentiel Artifact Registry créé de manière intégrée. Les images comprises dans le décompte max_images_to_retain sont toujours conservées quel que soit leur âge. N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée. Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 (valeur de Services_GCP). |
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité de pare-feu d'application web (WAF) Cloud Armor frontée par un équilibreur de charge HTTPS global. Offre une protection contre les menaces du Top 10 de l'OWASP, une atténuation des attaques DDoS et des contrôles de liste blanche/noire d'IP. Une fois activé, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR d'IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour mettre en liste blanche les plages d'IP du bureau ou du VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre
15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# WordPress through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$LB_HOST/wp-login.php"   # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/wp-login.php?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/wp-login.php?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `blog.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["blog.<your-domain>"]`. Surveillez le certificat à l'aide de
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/wp-login.php" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/wp-includes/css/dashicons.min.css" | grep -i -E "age|cache"`
  lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- **L'adresse du site WordPress suit l'équilibreur de charge.** WordPress génère chaque lien et redirection à partir
  de `WP_HOME`, que ce module définit à partir de `CLOUDRUN_SERVICE_URL`. Avec Cloud Armor activé, l'URL `run.app`
  est fermée et la plateforme y insère le nom d'hôte de l'équilibreur de charge (votre première
  entrée `application_domains`, ou l'hôte `nip.io`). Les liens présents dans les articles existants conservent l'ancienne
  adresse. **Cette combinaison n'a pas été testée lors du test du module.**
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière (rollback) supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit l'accès entrant (ingress) à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et un point de montage GCS Fuse sans perturber `wp-content`, et prouver que
> les médias que vous téléchargez dans WordPress survivent à un redémarrage.

**Ce que vous allez faire :** ajouter un bucket et un point de montage GCS Fuse · télécharger une image dans WordPress · forcer une nouvelle révision et relire l'image.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été manipulées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **No** | Liste de buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au projet et au nom de l'application), une classe de stockage, le versionnement, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est true. Exemple : [&#123; name_suffix = "uploads", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run sous forme de volume persistant partagé. Requis pour que WordPress conserve le répertoire wp-content contenant les fichiers téléversés, les thèmes et les plugins entre les redémarrages de conteneur. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/var/www/html/wp-content"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. WordPress utilise ce chemin pour persister les médias téléversés, les plugins installés et les thèmes. Utilisé uniquement lorsque enable_nfs est à true. (par ex., '/mnt/nfs', '/var/www/html/wp-content') |
| `gcs_volumes` | `[]` | **No** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "wp-uploads", bucket_name = "my-wp-uploads", mount_path = "/var/www/html/wp-content/uploads", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés CMEK du projet / `storage-key` s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS pour Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où elle modifie l'état KMS du projet. |

**Où WordPress conserve ses fichiers.** Le partage NFS est monté sur **`/var/www/html/wp-content`**
(`nfs_mount_path`), de sorte que les thèmes, les plugins et le dossier `uploads` résident sur le partage, et non dans le
conteneur. Les fichiers du noyau WordPress sont copiés dans le conteneur à partir de l'image à chaque démarrage,
ce qui explique pourquoi modifier `application_version` (Lab 3) met à jour WordPress tout en préservant votre contenu.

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

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /var/www/html/wp-content, and /cloudsql
```

**Écriture, redémarrage et lecture sur un fichier téléversé.** Connectez-vous à WordPress, ouvrez **Médias → Ajouter**, téléchargez une
petite image et copiez son **URL du fichier** (elle ressemble à `$SERVICE_URL/wp-content/uploads/<yyyy>/<mm>/<name>.png`).
Forcez ensuite une nouvelle révision et récupérez à nouveau l'image :

```bash
IMG_URL="<the File URL you copied>"
curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$IMG_URL"     # 200 and the file size
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$IMG_URL"     # the same 200 and size
```

L'image se trouve sur le partage NFS, elle survit donc aux nouvelles révisions et au passage à zéro. Le test du module
l'a également trouvée dans l'archive de sauvegarde (Lab 7, `nfs_files/`). (La **Mise à jour** suivante supprime à nouveau
la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- WordPress n'utilise pas le point de montage `media` de lui-même. Pour diffuser les fichiers téléversés depuis Cloud Storage
  au lieu de NFS, vous installeriez un plugin de déport qui dialogue avec l'API du bucket ; un point de montage GCS Fuse
  ne convient pas pour `uploads`, que WordPress écrit et redimensionne sur place.
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez pas `enable_nfs` et ne déplacez pas `nfs_mount_path`.** Sans le partage, chaque thème,
  plugin et fichier téléversé est perdu lorsque l'instance est remplacée, et le serveur NFS héberge également Redis
  (Lab 21).
- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket ainsi que son contenu (`force_destroy` vaut true par défaut).
- L'installation de plugins écrit sur le partage ; un plugin qui y conserve sa propre base de données SQLite ou ses fichiers de verrouillage
  peut mal se comporter, car NFS ne fournit pas le verrouillage attendu par ces moteurs.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data", location = "" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et le point de montage supplémentaire. Votre image téléversée reste dans
`wp-content/uploads` sur le partage.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité MySQL de WordPress, l'exposer sous des noms supplémentaires et faire pivoter son
> mot de passe automatiquement — et observer précisément ce qui se passe sur un WordPress en cours d'exécution lorsque vous le faites.

**Ce que vous allez faire :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement · activer la rotation automatique du mot de passe, l'exécuter et récupérer le site.
**Temps :** 30 à 40 min · **Coût :** faible (un job de rotation et un petit service de répartition) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **No** | Moteur de base de données Cloud SQL à provisionner. WordPress prend en charge MySQL. Utilisez 'MYSQL' ou 'MYSQL_8_0' pour des déploiements à version épinglée, ou 'NONE' pour ignorer le provisionnement de la base de données. |
| `db_name` | `"wp"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL MySQL. Injecté dans l'application WordPress en tant que variable d'environnement WORDPRESS_DB_NAME. (par ex., 'wp', 'wordpress_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"wp"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application WordPress. Injecté dans l'application en tant que variable d'environnement WORDPRESS_DB_USER. (par ex., 'wp', 'wordpress_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). La modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir la section *Points de vigilance*. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour prendre en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte. (ex. : 90) |

**`db_name` et `db_user` ne nomment rien.** WordPress affiche ces deux champs (par défaut `wp`).
Ils sont inertes pour le nommage : le socle crée toujours la base de données et l'utilisateur MySQL sous des noms préfixés par le tenant dérivés du nom du service, et les injecte en tant qu'`DB_NAME` et `DB_USER`,
que la configuration de WordPress lit. Dans le test du module, configurer les deux à `labwp` n'a créé aucune
base de données ni aucun utilisateur `labwp`, et `DB_NAME`/`DB_USER` sont restés inchangés. Laissez-les sur leurs valeurs par défaut.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_name_env_var_name     = "MYAPP_DB_NAME"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute les alias (une nouvelle révision) ainsi que le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service de rotation dédié (environ 4 minutes).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# The database and user the foundation really created
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep -v _schema
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"

# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "DB_HOST|DB_IP|DB_NAME|MYAPP_"
```

Attendez-vous à une base de données et un utilisateur nommés d'après le service (les tirets deviennent des underscores), et
`DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `MYAPP_DB_HOST = <private IP>` (égal à
`DB_IP`). **Ils diffèrent intentionnellement** : WordPress lit `DB_HOST` et communique avec MySQL via le socket Cloud
SQL ; un outil configuré avec l'alias se connecterait en TCP à l'adresse IP privée à la place.

Faites maintenant pivoter le mot de passe de bout en bout et observez le site :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s "$SERVICE_URL/" | grep -o -E "<title>[^<]*</title>|Error establishing a database connection"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version `ENABLED` avec la précédente
`DISABLED`. Le comportement du site dépend d'une ligne dans les logs de rotation :

- **`Step 4b: Rolling a new revision … Service restarted on the new password`** — le rotateur
  a redémarré WordPress lui-même. MySQL 8 et les versions ultérieures acceptent également l'ancien mot de passe jusqu'à la fin du
  job, de sorte que le site continue de fonctionner pendant que la nouvelle révision démarre. (Le test du module s'est exécuté avant que cela ne soit
  ajouté : le site affichait alors la page "Error establishing a database connection" de WordPress avec le code HTTP
  200 pendant 36 secondes.) `gcloud run services describe "$SERVICE" --project="$PROJECT"
  --region="$REGION" --format="value(status.latestReadyRevisionName)"` indique une nouvelle révision.
- **`password rotated but restart … failed`** — l'instance en cours d'exécution conserve le mot de passe qu'elle a lu au
  démarrage et sert la page d'erreur une fois que le job a invalidé l'ancien mot de passe. Lancez vous-même une nouvelle révision :

  ```bash
  gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
    --update-env-vars=ROTATION_CHECK="$(date +%s)"
  ```

Quoi qu'il en soit, confirmez avec `curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"` (le titre
de votre site) et connectez-vous sur `/wp-login.php`. Lors du test du module, le site a réapparu avec toutes ses données et
la connexion administrateur a fonctionné. (Les applications qui maintiennent un pool de connexions ouvert, comme Odoo, révèlent le problème
plus tard, lorsque leurs connexions se recyclent ; WordPress se connecte à chaque requête, il le montre donc immédiatement.)

La rotation s'exécute également selon son propre calendrier, avec le même effet :
`gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Vérifiez qu'aucun autre élément n'utilise l'ancien mot de passe : `gcloud sql users list` indique un seul utilisateur pour le service, et l'ancienne version du secret reste `DISABLED` (conservée pour un retour arrière, non utilisée).
- Un code HTTP 200 n'est pas une preuve de bonne santé ici : surveillez le texte de la page d'erreur et pas seulement le code
  de statut (les stratégies d'alerte du Lab 14 peuvent surveiller des métriques basées sur les logs).

#### Points de vigilance {#watch-out-for-10}

- **Un statut 200 masque la panne.** WordPress renvoie sa page d'erreur de base de données avec le statut 200, si bien qu'un
  test de disponibilité sur `/` continue de réussir alors que le site est hors service. Vérifiez le contenu (le titre du site),
  comme ci-dessus.
- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** WordPress ne prend en charge que MySQL ; `POSTGRES` ou `NONE` l'empêche
  de démarrer.

#### Rétablir {#revert-10}

Remettez les deux champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis
faites un apply. Le job de rotation, le répartiteur (dispatcher), le déclencheur et le compte du rotator sont supprimés ; la base de données conserve
le mot de passe le plus récent, qui correspond à la dernière version du secret, aucun redémarrage supplémentaire
n'est donc nécessaire.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents autour de WordPress ; le
> job `db-init` propre au module est conservé. Donnez à WP-Cron une horloge fiable.

**Vous allez :** enchaîner un job après le job d'init propre au module · ajouter un job planifié qui
exécute WP-Cron · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les utilisations courantes incluent la configuration de la base de données WordPress, l'activation de plugins et la configuration initiale. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "wp-install", image = "wordpress:latest", command = ["wp", "core", "install"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Yes | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le planning au format cron, les limites de ressources et des montages de volumes NFS ou GCS optionnels. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "wp-backup", schedule = "0 2 * * *", image = "wordpress:latest", command = ["wp", "db", "export"] }]. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init; mount_nfs puts wp-content at the NFS mount path
    name = "lab-marker", description = "Write a marker file into wp-content"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["mkdir -p /var/www/html/wp-content/uploads && date -u > /var/www/html/wp-content/uploads/lab-marker.txt && echo 'lab init job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "wp-cron", schedule = "*/15 * * * *", image = "curlimages/curl:8.10.1"
  # a literal URL: Cloud Run does not expand $(VAR); -f makes an HTTP error fail the job
  args = ["-fsS", "<your-service-url>/wp-cron.php?doing_wp_cron"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-wp-cron` et le déclencheur du planificateur (scheduler trigger), et exécute la
chaîne d'init dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
curl -s "$SERVICE_URL/wp-content/uploads/lab-marker.txt"     # the job's timestamp, served by WordPress

gcloud scheduler jobs describe "$SERVICE-wp-cron-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-wp-cron-trigger" --location="$REGION" --project="$PROJECT"
# after a minute: the latest execution succeeded (curl -f fails the job on any HTTP error)
gcloud run jobs executions list --job="$SERVICE-wp-cron" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.failedCount)"
```

Résultat attendu : les deux jobs d'init ont réussi, `lab-marker` après `db-init` ; le fichier marqueur est servi depuis
`wp-content/uploads`, ce qui prouve que le job et le service partagent le partage NFS ; le planificateur est
`ENABLED` avec votre cron ; et l'exécution manuelle a réussi.

#### Pour aller plus loin {#explore-further-11}

- WordPress exécute normalement WP-Cron lors des affichages de page, de sorte qu'un site discret passant à zéro réplica exécute ses
  articles planifiés en retard (Lab 4). Grâce à ce job en place, vous pouvez configurer
  `environment_variables = { WORDPRESS_CONFIG_EXTRA = "define('DISABLE_WP_CRON', true);" }`
  (Lab 6) pour que les visiteurs n'aient jamais à payer pour cela : l'élément `wp-config.php` de l'image évalue
  `WORDPRESS_CONFIG_EXTRA`. Non testé lors du test du module.
- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.

#### Points de vigilance {#watch-out-for-11}

- Le job `db-init` propre au module s'exécute toujours ; votre liste y est ajoutée. Un job personnel nommé `db-init`
  le **remplace**, utilisez donc d'autres noms.
- Les jobs d'init contournent le script de démarrage du conteneur WordPress ; ce sont de simples conteneurs exécutant
  votre commande.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- Un job cron appelant l'URL publique compte comme du trafic : toutes les 15 minutes, il réveille un service à mise à l'échelle à zéro (scale-to-zero) pendant quelques secondes.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés ; le job `db-init` propre au module est conservé. Supprimez le marqueur sous **Media** (Médias) si WordPress le liste, ou laissez-le : il ne pèse que quelques octets.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de WordPress à son temps de démarrage, configurer un test de disponibilité qui vous envoie une alerte, et ajouter
> votre propre alerte sur métrique.

**Vous allez :** inspecter et ajuster les sondes actives · créer un test de disponibilité sur `/wp-login.php` ·
ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Cloud Run (startup probe), qui détermine quand le conteneur WordPress est prêt à recevoir du trafic après son démarrage. Cloud Run ne dirigera pas de requêtes vers l'instance tant que cette sonde n'aura pas réussi. WordPress nécessite un failure_threshold élevé en raison de la configuration de la connexion à la base de données et du chargement des plugins lors du premier démarrage. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run (liveness probe), qui vérifie périodiquement si le conteneur WordPress en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Utilise la page d'installation de WordPress comme point de terminaison de santé pour confirmer que l'application PHP et la connexion à la base de données fonctionnent. Exemple : &#123; enabled = true, type = "HTTP", path = "/wp-admin/install.php", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application WordPress depuis plusieurs emplacements mondiaux. Déclenche une alerte si le point de terminaison devient inaccessible. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/wp-login.php", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "wordpress-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/wp-admin/install.php"
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 30, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Résultat attendu : la sonde de vivacité indique `periodSeconds: 30` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/wp-login.php` ciblant l'hôte du service (ou le nom d'hôte du
répartiteur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-wordpress-request-volume`. Dans la console,
**Monitoring → Uptime checks** (Tests de disponibilité) montre le test comme réussi depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- **Pourquoi la sonde de vivacité utilise `/wp-admin/install.php`.** Elle est publique et répond 200 à la fois
  avant l'exécution du programme d'installation et après, car la page de configuration du mot de passe arrive en premier. Cette page n'interroge pas la base de données, la sonde prouve donc qu'Apache et PHP répondent, et non que MySQL le fait. `/` ne conviendrait pas : avant l'installation, elle redirige (302)
  vers le programme d'installation. La sonde de démarrage (startup probe) est intentionnellement de type TCP, de sorte qu'un premier démarrage lent n'entraîne pas la suppression du conteneur.
- `/wp-login.php` ne renvoie un code 200 avec la base de données arrêtée que si WordPress parvient tout de même à l'afficher ; la page d'erreur de base de données de WordPress renvoie également un code 200 (Lab 12), ce qui signifie qu'un test de disponibilité prouve que le service répond, et non que le site fonctionne.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/wp-admin/install.php"
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---


---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis et l'impact de la configuration d'un mot de passe.

**Ce que vous allez faire :** lire les variables Redis injectées · changer le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis comme backend de cache d'objets pour WordPress. Lorsqu'il est défini sur true, configurez redis_host et redis_port pour pointer vers votre instance Redis. Fortement recommandé pour les déploiements WordPress en production afin de réduire la charge sur la base de données et d'améliorer les temps de chargement des pages grâce à la mise en cache persistante des objets. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par WordPress pour la mise en cache des objets. Requis lorsque enable_redis est défini sur true. Laissez vide pour utiliser la configuration Redis par défaut. À remplacer par un hôte Redis externe tel qu'une instance Memorystore (par ex., '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis écoute. Doit correspondre au port configuré sur l'instance Redis. WordPress l'utilise pour se connecter pour les opérations de cache d'objets (par ex., '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce que fait WordPress avec Redis.** L'image inclut l'extension PHP pour Redis, et le script de démarrage définit `WP_REDIS_HOST` et `WP_REDIS_PORT` dans `wp-config.php` à partir de ces variables. Cela ne met rien en cache en soi : WordPress n'utilise Redis qu'une fois que vous avez installé et activé un plugin de cache d'objets (par exemple **Redis Object Cache**, puis **Settings → Redis → Enable Object Cache**), qui lit ces constantes. L'étape du plugin n'a pas été exécutée lors du test du module. Le même fichier attribue à ce site sa propre base de données Redis et son propre préfixe de clé, limite le nettoyage (flush) du plugin aux clés de ce site et transmet le mot de passe Redis s'il y en a un.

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
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` (cette adresse avec le numéro de base de données de ce site ; une référence secrète lorsque le Redis du tenant a un mot de passe) |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.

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
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsque cette option est définie sur true, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, ce qui empêche l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR pour le niveau d'accès réseau ; vide = détecter les sous-réseaux du VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Journaliser les violations sans les bloquer. Conserver `true` jusqu'à ce que les journaux soient propres. |
| `organization_id` | `""` | Oui | ID d'organisation numérique ; requis pour les projets imbriqués dans des dossiers. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud (Cloud Audit Logs) détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement ADMIN_WRITE par défaut. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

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

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente qui est saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs de l'instance min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` se relancent également à chaque **Update**.

6. **Effectuer une sauvegarde avant les modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 13).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée disposant généralement uniquement d'une IP privée, utilisez **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe depuis `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service "always-on" (toujours actif) mobilise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez l'échelle avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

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

2. **Surveillance (monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation
   du processeur et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (Lab 6) ; vérifiez qu'il est vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 18), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans logs de conteneur :** lisez le titre de la page (Lab 15) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le front-end comme `/healthz`), ou 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Code 200 mais application en panne :** `/` répond avec un code 200 même lorsque la base de données est arrêtée — lisez le corps de la réponse (*Error establishing a database connection*, Lab 12).
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` (PostgreSQL) ou `Access denied for user` (MySQL, comme ici) après un apply ayant modifié `database_password_length` indique que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` qui suit correspond à une nouvelle tentative de psql sans SSL, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Service frère inaccessible (`404` de l'intérieur) :** `additional_services` sont purement internes et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 7).
- **L'application a perdu son URL Redis :** définir `redis_auth` retire `REDIS_URL` (Lab 11).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` à travers le front-end ; utilisez `/` (Lab 6). Pas de test de disponibilité du tout : le service passe à zéro.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec un test d'écriture-redémarrage-lecture (Lab 9/10) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor mettent 5 à 10 minutes à prendre effet après l'apply (Lab 17).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant toute modification (Labs 2, 5 et 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges propres
à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 14 | Fichiers `01-create.sql` / `02-insert.sql` locaux (les copies du bucket vont avec le bucket) | supprimer localement |
| Lab 16 | L'écran de marque / de consentement OAuth | ne peut pas être supprimé ; sans danger |
| Lab 17 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab I | Rôle supplémentaire accordé au compte `cloudrun-sa-…` **partagé** | `gcloud projects remove-iam-policy-binding` (illustré dans le Lab I) |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 18 | Politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'orga ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à WordPress pour les tâches 3 à 6 {#wordpress-specific-notes-for-tasks-36}

- **Mise à niveau de WordPress.** Définissez `application_version` sur la nouvelle version (Lab 3). L'image est reconstruite, la nouvelle révision copie les nouveaux fichiers du noyau, et WordPress demande à un administrateur de mettre à jour sa base de données lors de sa prochaine connexion. Effectuez d'abord une sauvegarde (Lab 7). Ne passez jamais à une version antérieure. Mettez à jour les plugins et les thèmes depuis le tableau de bord de WordPress comme d'habitude ; ils résident sur le partage NFS et survivent aux révisions.
- **Adresse du site.** L'adresse de WordPress est l'URL `run.app` du service, ou le nom d'hôte de l'équilibreur de charge lorsqu'il y en a un (Lab 10), définie à chaque requête à partir de `CLOUDRUN_SERVICE_URL`. Modifier **Settings → General → WordPress Address** n'a aucun effet durable.
- **« Error establishing a database connection » avec HTTP 200.** Après une rotation de mot de passe dont le redémarrage a échoué (Lab 12), démarrez une nouvelle révision. Vérifiez sinon que `db-init` a réussi et que `DB_HOST` est le socket `/cloudsql/...` (tâche 2, étape 4).
- **Suppression.** La destruction du déploiement supprime la base de données WordPress et son utilisateur de l'instance MySQL partagée (vérifié lors du test du module) et supprime les buckets, y compris les sauvegardes. `wp-content` sur le partage NFS ne se trouve pas dans un bucket : exécutez d'abord une exportation (Lab 7) et extrayez l'archive de `gs://gcs-$SERVICE-backups/` si vous avez à nouveau besoin du site.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module (par ex., "Wordpress: Deploy Wordpress CMS on Google Cloud Run with managed Cloud SQL, secure networking, and serverless scaling."). |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement (par ex., 'https://docs.radmodules.dev/docs/modules/Wordpress_CloudRun'). |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | see `variables.tf` | **No** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (e.g., ["Cloud Run", "Cloud SQL (MySQL 8.0)", "Secret Manager"]) |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement (par ex. 100). |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur vrai (true) et que Services_GCP n'a pas préconfiguré la politique. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions qui desservent activement du trafic ne sont jamais supprimées. Définissez sur 0 pour désactiver le nettoyage (par ex. 7). Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Yes | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30) secondes. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `startup_probe_config` | voir `variables.tf` | Yes | Porte d'accès avant qu'une instance ne reçoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez WordPress sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et passage à l'échelle | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid et répartir le trafic entre les révisions |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôlez qui peut accéder à l'URL `run.app` et ajoutez une authentification Google en amont de WordPress |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammez la sauvegarde de la base de données, effectuez-en une à la demande, visualisez son contenu et suivez la procédure de restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Stockez des scripts MySQL ordonnés dans un bucket et demandez au module de les exécuter sur la base de données WordPress |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placez WordPress derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajoutez des buckets et un point de montage GCS Fuse, et prouvez que les médias importés survivent à un redémarrage |
| Lab 12 — Backend de base de données | Trouvez la base de données MySQL et les identifiants de WordPress, ajoutez des alias de variables d'environnement et exécutez une rotation de mot de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajoutez votre propre job d'initialisation enchaîné et un job planifié qui exécute WP-Cron |
| Lab 14 — Observabilité et santé | Ajustez les sondes de WordPress, créez un test de disponibilité et une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir exactement quelles variables Redis le module injecte, et comment la définition de `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
