---
title: "Matomo sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Matomo sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Matomo_CloudRun.md @ ce7fdd13 sha256:ef11a98aefbb -->

# Matomo sur Cloud Run — Guide de lab {#matomo-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Matomo_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 35 à 50 minutes, dont la majeure partie à attendre le premier déploiement et la copie initiale du code de Matomo sur NFS lors du premier démarrage ; chaque lab thématique 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Matomo est une plateforme d'analyse Web gratuite et open-source (une alternative autohébergée à Google Analytics) écrite en PHP et adossée à MySQL. Le module **Matomo on Cloud Run** déploie l'image officielle avec le script de démarrage de ce module (`matomo:<application_version>`, par défaut `6-apache`, mis en miroir dans Artifact Registry — il n'y a pas de build personnalisé) en tant que service Cloud Run v2 (gen2) écoutant sur le port 80 (Apache avec PHP), adossé à une base de données MySQL 8.0 sur Cloud SQL accessible via l'adresse IP privée de l'instance. Le partage NFS est monté sur **l'ensemble de la racine des documents de Matomo, `/var/www/html`**.

Deux aspects de Matomo façonnent tout ce qui suit :

- **Son code réside sur NFS.** Lors du premier démarrage, le script de démarrage copie Matomo sur le disque partagé, ce qui prend quelques minutes, et la sonde de démarrage (startup probe) accorde environ dix minutes. Une copie interrompue est achevée au démarrage suivant.
- **Le déploiement installe Matomo.** Le job `matomo-setup` crée les tables, un premier site web et
  le propriétaire `admin`, avec un mot de passe provenant de Secret Manager. L'installateur web de Matomo est toujours désactivé,
  de sorte qu'aucun visiteur ne peut s'approprier le site. Voir [le guide](../modules/Matomo_CloudRun.md#3-matomo-application-behaviour).

Il s'agit d'un mince wrapper : les éléments spécifiques à Matomo (le nom de l'image, les paramètres `MATOMO_DATABASE_ADAPTER =
mysql` et `MATOMO_DATABASE_TABLES_PREFIX = matomo_`, le job `db-init` qui crée la
base de données et l'utilisateur MySQL, les sondes et le bucket `matomo-data`) proviennent de la configuration de l'application
Matomo partagée ; le wrapper fait correspondre l'hôte, l'utilisateur, le nom et le mot de passe de la base de données du socle
vers `MATOMO_DATABASE_HOST` (l'IP privée), `MATOMO_DATABASE_USERNAME`,
`MATOMO_DATABASE_DBNAME` et `MATOMO_DATABASE_PASSWORD` ; et tout le reste — réseau,
secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur
les fonctionnalités d'analytique de Matomo. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence,
puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris
  en vous connectant en tant que propriétaire généré. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Matomo avec les valeurs par défaut, se connecter en tant que propriétaire généré et trouver chaque ressource créée | 35–50 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Matomo sous son propre compte de service afin qu'aucune autre application ne puisse lire son mot de passe de base de données | 20–25 min | Non | Confinement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, modifier `application_version` et voir comment Matomo est mis à jour | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, supprimer le démarrage à froid de Matomo et répartir le trafic entre des révisions qui partagent une racine de documents NFS commune | 30–40 min | Oui (instance toujours active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant la page de connexion de Matomo | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande, voir ce qu'elle contient et parcourir sa restauration | 20-30 min | Faible | Un dump à restaurer (réalisé dans le lab) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Matomo, sur un domaine nip.io ou un domaine personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Vérifier que le partage NFS est la racine de documents de Matomo, prouver que l'installation survit à une nouvelle révision et ajouter un bucket avec un montage GCS Fuse | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données de Matomo et les noms sous lesquels elle la lit, voir quels champs sont inactifs et comprendre pourquoi la rotation des mots de passe demande de la prudence sur Matomo | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job après le job intégré `db-init` et ajouter un job planifié | 25 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Matomo (et comprendre pourquoi la sonde de démarrage ne doit pas être raccourcie), créer un test de disponibilité et une règle d'alerte personnalisée | 20 min | Faible | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir quelles variables Redis le module injecte (activées par défaut) et constater que Matomo ne les utilise pas | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Matomo depuis la plateforme RAD, connectez-vous en tant que propriétaire généré et
  localisez chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes
  de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la
  tâche 1).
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

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Matomo (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image de ce module au-dessus de `matomo:6-apache`, crée le secret du mot de passe
   de la base de données, exécute le job Cloud Run `db-init` (il crée la base de données et l'utilisateur MySQL, accorde à
   l'utilisateur tous les privilèges sur cette base de données, vérifie que l'utilisateur peut se connecter et effectue jusqu'à trois
   tentatives en cas d'échec), puis démarre le service. Sur Cloud Run, le job se termine avant que le service ne soit créé.
   Lors de son premier démarrage, le conteneur copie Matomo sur le partage NFS avant qu'Apache n'écoute.
   Les tables de Matomo sont créées par le job `matomo-setup`.
   Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL représente la majeure partie du temps ; cette étape est ignorée lorsque
   `Services_GCP` fournit déjà l'instance).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~matomo" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

La base de référence avec les valeurs par défaut : 1 vCPU / 2 Go, mise à l'échelle à zéro (`min_instance_count = 0`), une
instance au maximum, facturation du CPU basée sur les requêtes (le module ne déclare pas `cpu_always_allocated`,
de sorte que la valeur par défaut du socle `false` s'applique), MySQL sur l'IP privée (`enable_cloudsql_volume =
false`), le partage NFS monté sur `/var/www/html` (`enable_nfs = true`), `enable_redis = true` de sorte
que `REDIS_HOST` pointe vers le Redis du serveur NFS (Matomo ne l'utilise pas — Lab 21), le mot de passe de la base de données comme unique secret (Matomo n'en a aucun propre), et trois buckets :
`gcs-$SERVICE-data` (provenant de `storage_buckets`), `gcs-$SERVICE-matomo-data` (ajouté par la configuration
de Matomo ; rien n'y est monté) et `gcs-$SERVICE-backups`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # 200
   ```

   `/` est le chemin appelé par la sonde de vivacité (liveness) ; la sonde de démarrage est une vérification TCP sur le port 80. *Le
   test du 16-08-2026 enregistre uniquement que la configuration par défaut a été déployée et a servi du trafic ; le code d'état ci-dessus est celui attendu
   par la sonde du module, et non une valeur enregistrée.* Un démarrage à froid après un passage à zéro (scale-to-zero) prend quelques secondes ; le tout
   premier démarrage prend beaucoup plus de temps en raison de la copie sur NFS.

2. Vérifiez ce que le câblage de démarrage a transmis à Matomo :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'].startswith('MATOMO_') or x['name'] in ('DB_HOST','DB_IP','REDIS_HOST','NFS_SERVER_IP')})"
   ```

   Attendu : `MATOMO_DATABASE_ADAPTER = mysql`, `MATOMO_DATABASE_TABLES_PREFIX = matomo_`,
   `MATOMO_DATABASE_HOST` = l'IP privée de Cloud SQL, `MATOMO_DATABASE_DBNAME` et
   `MATOMO_DATABASE_USERNAME` = les noms préfixés par le tenant créés par le socle (et non `matomo`),
   `MATOMO_DATABASE_PASSWORD` une référence de secret, et `REDIS_HOST` égal à `NFS_SERVER_IP`.
   *Code uniquement sur Matomo : le mapping `db_*_env_var_name` du wrapper dans
   `modules/Matomo_CloudRun/main.tf` ; sur Cloud Run, l'alias d'hôte transporte toujours l'IP privée.*

3. **Connectez-vous en tant que propriétaire.** Lisez le mot de passe généré, ouvrez le site et connectez-vous en tant que `admin` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter='name~matomo.*admin-password' --format='value(name)' | head -1)"
   ```

   Modifiez le mot de passe et l'adresse e-mail sous **Administration → Personal → Security**, ainsi
   que le nom et l'adresse du premier site web sous **Administration → Websites**.

Ce que la configuration de référence a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.volumes,spec.template.spec.containers[0].volumeMounts)"   # nfs -> /var/www/html
```

Attendez-vous au job `db-init` (ainsi qu'aux jobs de base de données et de sauvegarde du socle), au seul secret de mot de passe de base de données, aux trois buckets listés dans la tâche 1 et à un volume NFS monté sur
`/var/www/html`.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Matomo sous son propre compte de service à moindre privilège au sein d'un projet partagé.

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
dedicated_service_account_id = "matomo-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: matomo-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~matomo-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-matomo-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Matomo still works under the new identity (DB password, DB and NFS reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez
  cette opération lors d'une période calme. Le vider remet Matomo sur le compte partagé.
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

*Vérifié sur `App_CloudRun` ; non réexécuté sur Matomo.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"matomo"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace (par ex., 'matomo', 'matomo-prod'). |
| `display_name` | `"Matomo"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme, la console Cloud Run et les tableaux de bord de surveillance (par ex., 'Matomo', 'Matomo Analytics'). |
| `description` | `"Matomo Web Analytics on Cloud Run"` | Oui | Brève description de l'objectif de l'application. Alimente le champ de description du service Cloud Run et la documentation de la plateforme (par ex., 'Matomo Web Analytics sur Cloud Run'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; il n'est affiché nulle part. |
| `application_version` | `"6-apache"` | Oui | Tag de l'image Matomo officielle sur laquelle ce module s'appuie. Utilisez un tag Apache, tel que 6-apache pour le dernier Matomo 6, 5-apache pour le dernier Matomo 5, ou une version exacte telle que 6.0.1-apache. Un site sur Matomo 5 ne passe à 6 qu'avec allow_matomo_major_upgrade = true. L'application d'une version plus récente met à jour le programme et la base de données du site. Une version plus ancienne n'est jamais installée par-dessus une plus récente, car Matomo ne peut pas revenir en arrière. |
| `allow_matomo_major_upgrade` | `false` | Oui | Permet à une mise à jour de faire passer un site existant à la version majeure suivante de Matomo, par exemple de 5 à 6. Cela met à niveau la base de données, ce qui ne peut pas être annulé sans sauvegarde. Vérifiez d'abord que vos plugins prennent en charge la nouvelle version et sauvegardez la base de données. Non requis pour les nouveaux sites ou pour les mises à jour au sein d'une même version majeure. |
| `php_memory_limit` | `"512M"` | Oui | Limite de mémoire PHP appliquée au conteneur Matomo. À augmenter pour les instances à fort trafic ou la génération de rapports lourds. Doit être spécifiée avec un suffixe d'unité (par ex., '512M', '256M', '1G'). |
| `upload_max_filesize` | `"64M"` | Oui | Taille maximale d'un fichier unique pouvant être téléchargé via la médiathèque de Matomo ou l'installateur de plugins. Doit être égale ou inférieure à post_max_size (par ex., '64M', '128M'). |
| `post_max_size` | `"64M"` | Oui | Taille maximale des données POST acceptées par PHP. Doit être supérieure ou égale à upload_max_filesize pour autoriser le téléchargement de fichiers volumineux. (ex. : '64M', '128M') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Matomo (lab)"     # free text, safe to change any time
application_version = "<an exact tag>"   # e.g. a 5.x.y-apache tag from Docker Hub's official matomo image
```

Le `6-apache` par défaut est un tag mobile : il suit chaque version de Matomo 5. Épingler un tag
exact rend les déploiements ultérieurs reproductibles.

**Ce que ce groupe modifie réellement sur Matomo :**

- `display_name` atteint la configuration du module et est affiché par la plateforme ; il ne
  renomme aucune ressource.
- `description` est **inerte** : la configuration de Matomo ne comporte aucune description, et le
  socle définit la description du service à partir de la configuration du module, et non de ce champ.
- `php_memory_limit`, `upload_max_filesize` et `post_max_size` sont appliqués à chaque démarrage.
  `upload_max_filesize` ne doit pas être supérieur à `post_max_size`.
- `application_version` modifie l'image et Matomo lui-même. Le job `matomo-setup` met à jour le
  programme sur le disque partagé et la base de données avant que la nouvelle révision ne serve du trafic. Une version plus ancienne n'est
  jamais installée par-dessus une plus récente, et la version majeure suivante nécessite
  `allow_matomo_major_upgrade = true`.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Un changement de version construit une nouvelle image avec Cloud Build, exécute le
job `matomo-setup` et crée une nouvelle révision ; le nom affiché
est mis à jour sur place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# The image the revision runs
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # …/matomo:<your tag> (or its digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Connectez-vous ensuite et lisez la version de Matomo sous **Administration → System → System Check** : il s'agit
de la version du nouveau tag. Vos rapports sont toujours
là : les données se trouvent dans Cloud SQL et `config.ini.php` est sur NFS, et non dans la révision. *Montée de version
et nouvelle révision vérifiées sur `App_CloudRun` ;
la mise à jour de Matomo lui-même figure dans le journal de test.*

#### Pour aller plus loin {#explore-further-1}

- Définissez `upload_max_filesize = "128M"` avec `post_max_size = "64M"` et lisez le rejet au moment du plan — c'est le seul comportement de ces deux champs.
- Lire le condensé (digest) d'un tag mobile :
  `gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un tout nouveau service, une nouvelle base de données, de nouveaux buckets et un nouveau répertoire NFS, tout en abandonnant ou en détruisant les anciens.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Un tag avec une version de PHP plus ancienne que celle requise par Matomo installé peut corrompre Matomo ; vérifiez les exigences de Matomo avant de basculer vers une image plus ancienne.

#### Rétablir {#revert-1}

Conserver `display_name = "Matomo"`. Laisser `application_version` tel quel : un site ne revient jamais à une version de Matomo plus ancienne sans sauvegarde de base de données.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Matomo, supprimer son démarrage à froid et procéder à un déploiement progressif avec répartition du trafic (traffic splitting).

**Vous allez :** augmenter le processeur/la mémoire · passer à un processeur toujours alloué et à une instance chaude · autoriser une
deuxième instance · étiqueter et répartir le trafic entre les révisions · voir quels champs d'exécution sont actifs.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` avec un processeur toujours alloué facture
une instance 24h/24 (environ 40 $ US supplémentaires par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure connexe (stockage, IAM, base de données) sans déployer le conteneur de l'application Matomo. Utile pour des déploiements par étapes ou des workflows privilégiant l'infrastructure. |
| `container_image_source` | `"custom"` | **No** | 'custom' build sa propre image pour ce module, qui correspond à l'image officielle de Matomo augmentée d'un script de démarrage qui installe, met à jour et protège le site. 'prebuilt' déploie l'image nommée dans container_image. Avec un container_image vide ou avec l'image officielle de Matomo, c'est la propre image du module qui est toujours utilisée, car l'image officielle affiche l'installateur de Matomo à chaque visiteur. |
| `container_image` | `""` | Yes | URI complète de votre propre image. Laissez vide pour utiliser l'image de ce module. L'image officielle de Matomo (telle que matomo:5-apache) est remplacée par l'image de ce module portant le même tag. Votre propre image doit veiller à maintenir le programme d'installation Web de Matomo fermé d'elle-même. |
| `cpu_limit` | `"1000m"` | Yes | Limite de processeur (CPU) allouée à chaque instance de conteneur. Spécifiée en millicores (par ex. '1000m' = 1 vCPU). Matomo avec MySQL requiert un minimum de 1 vCPU ; augmentez cette valeur pour les instances à fort trafic ou pour le traitement lourd de rapports et d'archivage. (par ex. '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi. Matomo avec PHP 8.x requiert un minimum de 512Mi ; 2Gi sont recommandés pour les instances de production. (par ex. '2Gi', '4Gi') |
| `min_instance_count` | `0` | Yes | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité en permanence. Définissez sur 1 pour garantir que Matomo est toujours disponible sans délai de démarrage à froid. Définissez sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero) afin de réaliser des économies dans les environnements hors production. (par ex. 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Limitez à 1, sauf si le stockage NFS partagé et l'affinité de session sont confirmés pour prendre en charge les déploiements multi-instances. (par ex. 1) |
| `container_port` | `80` | Yes | Port TCP sur lequel l'application Matomo écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Matomo s'exécute sur Apache, dont le port par défaut est le 80. (par ex. 80) |
| `container_resources` | `null` | Yes | Limites structurées des ressources CPU et mémoire pour le conteneur. Lorsqu'il est défini, ce paramètre prévaut sur cpu_limit et memory_limit. Utile pour spécifier des requêtes de ressources en plus des limites afin d'obtenir un placement plus précis. Laissez à null pour utiliser directement cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "2Gi" }. |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté lors du plan. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes autorisée par Cloud Run pour qu'une requête unique se termine avant de renvoyer un délai d'attente (timeout) 504. Augmentez cette valeur pour les opérations de Matomo de longue durée, telles que l'archivage de rapports ou les importations importantes de journaux/données. Plage valide : 0–3600. (par ex. 300) |
| `enable_cloudsql_volume` | `false` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run sous forme de volume exposant un socket de domaine Unix (au niveau de cloudsql_volume_mount_path), permettant des connexions par socket à Cloud SQL MySQL. Désactivé par défaut pour Matomo : l'image officielle est configurée via MATOMO_DATABASE_HOST, qui est reliée à l'IP privée de l'instance pour une connexion TCP directe via le VPC. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration avancée de Cloud Run non exposée en tant d'attribut Terraform de premier niveau. (par ex. &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource de service Cloud Run. S'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts par service ou le regroupement opérationnel (par ex., &#123; category = "production", tier = "cms" }). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix de Cloud SQL Auth Proxy est monté. La configuration de la base de données de l'application doit référencer ce chemin lors de l'utilisation de connexions par socket. Utilisé uniquement lorsque enable_cloudsql_volume est à true (ex. : '/cloudsql'). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (valeur par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 en clair lorsque l'application le prend en charge (ex. : 'http1' ou 'h2c'). |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages dans les environnements de production. Désactivez uniquement si l'image est déjà disponible dans un registre privé. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour des déploiements canari (canary) ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la révision la plus récente. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster report rendering
memory_limit         = "2Gi"     # the default; raise to 4Gi for large report archiving runs
cpu_always_allocated = false     # see Explore further
min_instance_count   = 1         # no cold start for the tracker or the UI
max_instance_count   = 1         # see Watch out for
timeout_seconds      = 600       # browser-triggered archiving of large reports can be slow
service_labels       = { tier = "analytics" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'true'` (basé sur les requêtes), `timeoutSeconds: 600`, ainsi que votre libellé (label) et
votre annotation. Confirmez ensuite qu'une instance reste active (warm) : attendez 20 minutes sans trafic et chronométrez une requête —
elle doit répondre en nettement moins d'une seconde au lieu de subir un démarrage à froid (cold start).

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur Matomo.*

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
- **CPU toujours alloué (Always-allocated CPU).** Ce module ne déclare pas `cpu_always_allocated`, le champ ne figure donc pas sur le formulaire de Matomo et la valeur par défaut du socle `false` s'applique toujours ; l'extrait ci-dessus est fourni à titre indicatif uniquement. Matomo n'y lance aucun worker en arrière-plan : les rapports sont archivés lorsqu'un utilisateur les consulte (archivage déclenché par le navigateur), au sein d'une requête, de sorte que le processeur (CPU) lié aux requêtes suffit.
- **Démarrage à froid.** Avec `min_instance_count = 0`, attendez 20 minutes, puis chronométrez `/` : la première requête prend en charge le démarrage d'Apache. Le **tout premier** démarrage est différent : il copie Matomo sur le stockage NFS, raison pour laquelle la sonde de démarrage (startup probe) autorise dix minutes (TCP, première vérification immédiate, 600 × 1 s). **Un visiteur arrivant alors que le service est mis à l'échelle à zéro est tout de même suivi** — la requête de suivi le réveille elle-même —, mais il subit le démarrage à froid.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` doit rester supérieur ou égal à 512Mi : la 2e génération (gen2) de Cloud Run refuse en deçà. La valeur par défaut de 2Gi est confortable pour Matomo.
- `container_port` doit rester à 80 — Apache dans l'image officielle `-apache` écoute sur ce port.
- `container_image_source = "custom"` ne comporte pas de Dockerfile dans la configuration de Matomo, l'apply échoue donc. Conserver `custom`.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible ; revenir à 0 supprime le test de disponibilité.
- **Réfléchissez bien avant d'augmenter `max_instance_count`.** Les deux instances serviraient la même racine de documents NFS et `config.ini.php`, de sorte que le code et les paramètres de Matomo sont partagés, mais les caches de fichiers et les sessions de Matomo résident également sur ce partage et le module ne les fait pas basculer vers Redis (Lab 21). Une seconde instance n'a pas été testée sur ce module. **Ne laissez jamais deux instances démarrer sur un partage vide** — deux points d'entrée effectuant une copie simultanément présentent le même risque qu'une copie interrompue. *Code uniquement.*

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

**`container_build_config`** (et `container_resources`) sont répertoriés par souci d'exhaustivité :
`container_build_config` n'est pas référencé par ce wrapper, et
`container_resources`, lorsqu'il est défini, remplace `cpu_limit` et `memory_limit`.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Matomo et exiger une connexion Google avant que quiconque ne voie la page de connexion de Matomo.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé au dernier choix lorsque Cloud Armor/CDN est activé (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application Matomo. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge (load balancer) requis. Utile pour restreindre l'accès aux seuls utilisateurs autorisés. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. |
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

Ensuite, définissez à nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200. *Vérifié sur
`App_CloudRun` ; non réexécuté sur Matomo.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` non authentifié
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Matomo.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  que l'agent de service IAP est l'appelant et aucun `allUsers`.
- **Mesures de protection, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : l'activation d'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Matomo inaccessible
  par quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Matomo (SMTP, la Marketplace et
  les vérifications de mise à jour, téléchargements de bases de données GeoIP) via Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ;
  la page `Error 404 (Not Found)!!1` de Google = autorisation d'appelant manquante ; la propre page 404
  de Matomo = chemin erroné.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une connexion en amont de Matomo ; Matomo nécessite toujours sa propre authentification en aval.
- **IAP et `ingress = "internal"` bloquent tous deux le suivi.** Le tracker JavaScript de vos sites web
  appelle `matomo.js` et `matomo.php` depuis les navigateurs de vos visiteurs, lesquels ne peuvent pas passer par IAP ni atteindre
  un service exclusivement interne. Utilisez-les pour un lab, pour une installation sécurisée, ou pour une instance qui
  importe uniquement des journaux (logs) — et non pour une instance qui collecte le trafic d'un site web en production.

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

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte brut injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration non sensible de Matomo, telle que les paramètres PHP ou les feature flags. Pour les valeurs sensibles telles que les mots de passe de base de données, utilisez plutôt secret_environment_variables. (par ex. &#123; MATOMO_DATABASE_TABLES_PREFIX = "matomo_" &#125;) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue à l'exécution ; le texte en clair n'est jamais stocké dans l'état Terraform. (par ex. &#123; MATOMO_DATABASE_PASSWORD = "matomo-db-password" &#125;) |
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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure —, pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non réexécuté sur Matomo.*

**Ce que Matomo en fait.** L'image officielle lit uniquement les variables `MATOMO_DATABASE_*`,
pour le script de démarrage. Les propres paramètres de Matomo (e-mail/SMTP, hôtes de confiance, en-têtes de proxy) résident dans `config/config.ini.php` sur le partage NFS et dans ses pages d'**Administration**, et non dans l'environnement. Par conséquent, une variable que vous ajoutez ici atteint bien le conteneur, mais Matomo l'ignore à moins qu'un composant ne la lise. *Comportement du code et de l'image ; non testé sur Matomo.*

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

> **Objectif :** planifier les sauvegardes de la base de données de Matomo, en effectuer une à la demande, voir ce que contient
> une sauvegarde et savoir comment en restaurer une.

**Vous allez :** modifier la planification et la rétention des sauvegardes · exécuter une sauvegarde à la demande et ouvrir
l'archive · parcourir (ou exécuter) une restauration.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** une
restauration nécessite un fichier préparé (staged) dans `gs://gcs-$SERVICE-backups/`. Matomo ne fournit aucun dump de validation,
de sorte que l'étape de restauration utilise une sauvegarde effectuée dans ce lab, et elle **restaure par-dessus la base de
données en production**.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données et de NFS s'exécute. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'importation de base de données lors du déploiement. Lorsqu'elle est définie sur true, le module exécute un job Cloud Run pour restaurer le fichier de sauvegarde spécifié par backup_file à partir de la source définie par backup_source. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' pour importer depuis un identifiant de fichier Google Drive. GCS est recommandé en production pour de meilleures sécurité et performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'identifiant de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension du fichier (GCS uniquement). Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true (par ex., 'sql', 'gz', 'tar', 'auto') |

**`backup_uri` ne fait rien.** Ce module dispose également d'un champ `backup_uri` demandant un URI 
`gs://` complet. Ce wrapper ne le transmet pas, sa valeur n'est donc jamais utilisée ; l'importation lit uniquement
`backup_file` (sur le formulaire), un chemin situé à l'intérieur du bucket de sauvegardes du module.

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

# Take a backup now and find the file (list recursively)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -r -l "gs://gcs-$SERVICE-backups/"

LATEST=$(gcloud storage ls -r "gs://gcs-$SERVICE-backups/backups/" | grep tar.gz | sort | tail -1)
gcloud storage cp "$LATEST" ./matomo-backup.tar.gz
tar -tzf matomo-backup.tar.gz | head -20
```

*Vérifié sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md), Lab 7), qui exécute le même
job d'exportation sur le même chemin Cloud SQL pour MySQL et qui, tout comme Matomo, utilise NFS.* L'exportation y
produisait un `.tar.gz` contenant `database.sql` (un dump MySQL des tables de l'application) et `nfs_files/`, une
copie du partage NFS. Pour Matomo, `database.sql` contient les tables `matomo_*` (sites, utilisateurs,
journaux de visites bruts et rapports archivés) ; étant donné que le partage est la racine des documents de Matomo, `nfs_files/`
devrait contenir le code de Matomo, les plugins et `config/config.ini.php` — à vérifier avec
`tar -tzf matomo-backup.tar.gz | grep config.ini.php`. *Non vérifié sur Matomo.*

**Restauration (optionnelle, déploiements de lab uniquement).** Copiez le nom de fichier de l'archive (la partie après
`backups/`) et effectuez une deuxième mise à jour :

```hcl
enable_backup_import = true                          # restore once during this apply
backup_source        = "gcs"
backup_file          = "backups/<archive-name>.tar.gz"
backup_format        = "tar.gz"
```

Pour restaurer uniquement la base de données, préparez (stage) plutôt un fichier `.sql` brut et définissez `backup_format = "sql"`.
La restauration n'a pas été exécutée sur Matomo ni sur la référence MySQL — à considérer comme du *code uniquement*.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Déplacer un Matomo existant : uploadez un `mysqldump` d'un autre Matomo vers `gs://gcs-$SERVICE-backups/` et
  restaurez-le comme décrit ci-dessus. Reportez le `salt` de l'autre instance depuis son `config.ini.php` vers celui
  de celle-ci (le sel signe les jetons), et conservez son préfixe de table `matomo_` ou modifiez
  `[database] tables_prefix` pour qu'il corresponde. Exécutez le script de mise à jour de Matomo par la suite si la source était plus ancienne.
  *Comportement produit de Matomo ; code uniquement.*

#### Points de vigilance {#watch-out-for-5}

- Une importation ne remplace jamais d'elle-même les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"*, et la mise à jour échoue. Restaurez sur un nouveau site. Pour remplacer les données intentionnellement, accordez l'autorisation ponctuelle mentionnée par l'erreur ; tout ce qui a été enregistré depuis la sauvegarde sera alors perdu. Le même fichier n'est pas restauré deux fois : une note dans le bucket de sauvegardes l'en empêche. Définissez `enable_backup_import = false` une fois la restauration effectuée.
- `backup_file` est un chemin à l'intérieur du bucket de sauvegardes, et non un URI. Un nom incorrect fait échouer le job d'importation, et l'apply avec lui.
- Le bucket de sauvegardes est supprimé avec le déploiement. Copiez les archives que vous souhaitez conserver ailleurs avant la Tâche 6.
- Une importation qui échoue avec `Access denied for user` signifie généralement que le mot de passe de la base de données et
  le secret ont divergé (Lab 12, `database_password_length`) ; relancez `$SERVICE-db-init`.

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

**`binauthz_evaluation_mode` est sans effet sur Matomo.** Le wrapper le déclare mais ne le transmet pas
au socle, de sorte que la politique du projet est créée avec la valeur par défaut propre au socle, peu importe ce que vous
choisissez ici. Lisez le mode directement depuis `gcloud container binauthz policy export` plutôt que
de le supposer.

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

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub constitue une configuration externe et ne fait pas partie de cet enregistrement.*

Un déclencheur CI/CD n'a de sens que si vous maintenez votre propre référentiel d'images
Matomo ; avec l'image par défaut, il n'y a rien à build.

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

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de Matomo dans le cadre d'un
> déploiement.

**Vous allez :** stocker deux scripts MySQL interdépendants dans un bucket · les exécuter via le
job du module · prouver qu'ils se sont exécutés dans l'ordre, en tant qu'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les
scripts. Ce lab utilise le propre bucket de sauvegardes du module, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS sur la base de données de l'application après le provisioning. Utile pour les migrations de bases de données Matomo, la création de tables personnalisées ou le chargement de données initiales (seed). Configurez le bucket source et le chemin à l'aide de custom_sql_scripts_bucket et custom_sql_scripts_path. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root au lieu de l'utilisateur de la base de données de l'application. À n'activer que lorsque les scripts nécessitent des privilèges élevés tels que la création d'utilisateurs, l'installation de plugins ou la modification du schéma système MySQL. Utilisé uniquement lorsque enable_custom_sql_scripts est true. |
| `nfs_instance_name` | `""` | **Non** | Cible une VM NFS spécifique au lieu de l'auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** se trouvent également dans ce groupe sur Matomo. Ils
définissent le serveur NFS derrière `enable_nfs` : une VM existante désignée par son nom, ou le nom de base pour celle que ce
déploiement crée lorsqu'aucune n'est trouvée. Laissez ces deux paramètres sur leurs valeurs par défaut avec un socle `Services_GCP`,
qui fournit le serveur.

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue bruyamment :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id INT AUTO_INCREMENT PRIMARY KEY, note VARCHAR(100));\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n" > 02-insert.sql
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
```

Attendez-vous à `Found 2 SQL script(s)`, `Executing scripts as application user: …`, puis `01-create.sql`
avant `02-insert.sql`, chacun suivi de `✓ Script … executed successfully`. *Vérifié sur
WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md), lab 9) ; non re-testé sur Matomo.* Pour voir la ligne,
ouvrez **Cloud SQL Studio** sur `$SQL_INSTANCE`, connectez-vous à la base de données Matomo avec l'utilisateur et
le mot de passe de la tâche 2 et exécutez `SELECT * FROM lab_order;`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-user.sql` avec `CREATE USER IF NOT EXISTS 'labreader'@'%' IDENTIFIED BY '<pw>';` et
  exécutez-le avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe
  vide n'exécuterait silencieusement rien).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute. Écrivez des scripts
  idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables `matomo_*` de Matomo directement depuis SQL ; Matomo possède
  ce schéma et met en cache ses paramètres. Utilisez les pages d'administration ou
  les commandes `php /var/www/html/console`.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket et le chemin ; faites un apply. Supprimez les
fichiers mis en place avec `gcloud storage rm "gs://gcs-$SERVICE-backups/sql/**"`. La table `lab_order` reste dans
la base de données ; supprimez-la depuis Cloud SQL Studio si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Matomo derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · atteindre
Matomo sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale,
une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :**
aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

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

# Matomo through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                            # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Résultat attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un b bannissement basé sur le débit, et les deux
URL de test renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non re-testé sur Matomo.*

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `analytics.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["analytics.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/matomo.js" | grep -i -E "age|cache"`
  lors de requêtes répétées. La mise en cache de `matomo.js` est sans conséquence ; une réponse en cache pour `matomo.php`
  ferait perdre des données de suivi, vérifiez donc ses en-têtes également.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- **Informez Matomo du nouveau nom d'hôte.** Le déploiement a enregistré l'hôte `run.app` comme approuvé, et
  l'équilibreur de charge utilise cet hôte. Les requêtes adressées au nom d'hôte de l'équilibreur de charge affichent l'avertissement de Matomo
  concernant l'hôte non approuvé tant que vous ne l'avez pas ajouté sous **Administration → System → General settings →
  Trusted Matomo hostname** (ou via une ligne `trusted_hosts[]` sous `[General]` dans
  `/var/www/html/config/config.ini.php`). Mettez également à jour le code de suivi sur vos sites pour pointer vers le nouvel hôte.
  L'équilibreur de charge transmet le trafic HTTP en clair à Matomo ; si les liens générés utilisent le protocole `http://`, définissez
  `assume_secure_protocol = 1` sous `[General]`. *Configuration produit Matomo ; non testé ici.*
- Le bannissement basé sur le débit compte les requêtes par IP client. Un trafic provenant de nombreux visiteurs derrière un même NAT
  peut déclencher ce mécanisme ; surveillez l'apparition de `429` sur `matomo.php`.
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

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** vérifier que le partage NFS constitue l'intégralité de la racine du document de Matomo, prouver que l'installation
> survit à une nouvelle révision et ajouter un bucket monté via GCS Fuse.

**Vous allez :** relire le point de montage NFS · effectuer un remplacement suivi d'une relecture de l'installation · ajouter un bucket
et un montage GCS Fuse · identifier les paramètres NFS qui ne doivent jamais être modifiés.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** Tâche 2
(Tâche 2). Les deux options CMEK créent un trousseau de clés et des clés KMS ; elles n'ont pas été testées lors du
test global.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **No** | Liste de buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au projet et au nom de l'application), une classe de stockage, le versionnement, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est true. Exemple : [&#123; name_suffix = "uploads", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `true` | **No** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. Nécessaire pour que Matomo conserve sa racine de documents (configuration, plugins et assets générés) entre les redémarrages de conteneurs. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/var/www/html"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Matomo y conserve son répertoire d'application — configuration (config.ini.php), plugins installés et assets générés —, cette valeur pointe donc par défaut vers la racine du document Matomo. Le script de démarrage copie Matomo vers un volume vide. Utilisé uniquement lorsque enable_nfs est à true. (ex. : '/var/www/html') |
| `gcs_volumes` | `[]` | **No** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "matomo-data", bucket_name = "my-matomo-data", mount_path = "/var/www/html/misc/user", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés CMEK du projet / `storage-key` s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS pour Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où elle modifie l'état KMS du projet. |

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

`storage_buckets` remplace la liste du module, il faut donc réaffirmer `data`. Le bucket `matomo-data` provient
de la configuration de Matomo, et non de cette liste ; il est créé et **n'est jamais monté** — rien dans
le module n'y écrit.

**Ne touchez pas à `enable_nfs` ni à `nfs_mount_path`.** Le partage monté sur `/var/www/html` *est* l'installation
de Matomo : code, plugins et `config/config.ini.php`. Désactivez NFS, ou montez-le
ailleurs, et la prochaine révision démarrera avec une racine de document vide ; le script de démarrage recopies
Matomo et restaure `config.ini.php` à partir de la base de données, mais les plugins et les fichiers que vous aviez ajoutés ont
disparu. Ne pointez pas non plus
`gcs_volumes` vers `/var/www/html` : GCS Fuse ne remplace pas le partage, et le
plan ne vérifie pas la présence d'un montage GCS sur le chemin NFS. (Le texte descriptif de `enable_nfs` indique qu'il provisionne
un dossier réseau partagé (NFS) ; sur un socle `Services_GCP`, le partage est la VM NFS partagée.)

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect gcs-$SERVICE-media at /mnt/gcs-media and the NFS volume at /var/www/html
```

*Création de bucket et montages GCS Fuse vérifiés sur `Odoo_CloudRun` ; non relancés sur Matomo.*

**L'installation survit à une nouvelle révision — le test qui compte.** Cette nouvelle révision est
elle-même le test : le conteneur a démarré à partir d'une image fraîche sans rien sur son propre disque. Ouvrez
`$SERVICE_URL` à nouveau. Vous devriez arriver sur **la page de connexion super-utilisateur de Matomo**,
et non sur l'installateur, car `config.ini.php` a été relu depuis le NFS. La mise à l'échelle à zéro (scale-to-zero) a le même effet ;
pour forcer un autre nouveau départ sans rien changer :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

(Le **Update** suivant supprime `LAB_RESTART` ; c'est sans conséquence.) *Non consigné sur Matomo : la
référence du 16/08/2026 n'indiquait pas d'installation. Que la copie soit ignorée lorsque `matomo.php`
existe est un comportement inhérent à l'image, décrit dans le texte `nfs_mount_path` du module.*

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- `nfs_instance_name` / `nfs_instance_base_name` (dans ce groupe sur Matomo) choisissent le serveur NFS : une
  VM existante par son nom, ou le nom de base pour celle que ce déploiement crée lorsqu'aucune n'est trouvée. Laissez
  tous les deux sur leurs valeurs par défaut sur un socle `Services_GCP`, qui fournit le serveur.
- `enable_redis = true` (Lab 21) dépend de ce serveur NFS : sans `redis_host`, `REDIS_HOST` est
  la VM NFS, qui exécute également Redis.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket ainsi que son contenu (`force_destroy` vaut true par défaut).
- **Le premier démarrage est lent.** La copie de Matomo vers un partage vide prend quelques minutes. Une
  copie interrompue est terminée au démarrage suivant.
- `execution_environment = "gen1"` avec NFS ou GCS Fuse est rejeté lors du plan (Lab 4).

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et retire le montage supplémentaire.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver la véritable identité MySQL de Matomo et les noms sous lesquels Matomo la lit, voir quels
> champs de ce groupe sont inactifs, et comprendre pourquoi la rotation des mots de passe nécessite de la prudence sur Matomo.

**Vous allez :** lire la base de données et l'utilisateur créés par le socle · voir que `db_name`, `db_user`
et `database_type` ne changent rien · activer la rotation automatique des mots de passe et vérifier ce que Matomo
fait avec le nouveau mot de passe.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) ·
**Prérequis / configuration externe :** Tâche 2 ; une sauvegarde (Lab 7) avant
la rotation.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **No** | Moteur de base de données Cloud SQL à provisionner. Matomo nécessite MySQL/MariaDB. Utilisez 'MYSQL' ou 'MYSQL_8_0' pour les déploiements à version épinglée, ou 'NONE' pour ignorer le provisionnement de la base de données. |
| `db_name` | `"matomo"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL MySQL. Injecté dans l'application Matomo en tant que variable d'environnement MATOMO_DATABASE_DBNAME. (par exemple, 'matomo', 'matomo_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"matomo"` | Yes | Nom d'utilisateur de la base de données créé pour l'application Matomo. Injecté dans l'application en tant que variable d'environnement MATOMO_DATABASE_USERNAME. (par exemple, 'matomo', 'matomo_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). La modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir la section *Points de vigilance*. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour prendre en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte. (ex. : 90) |

**Ce qui est actif dans ce groupe sur Matomo.** Le socle crée toujours la base de données MySQL et
l'utilisateur sous des noms préfixés par le tenant et dérivés du nom du service (les tirets deviennent des underscores), de sorte que
`db_name` et `db_user` ne nomment rien. `database_type` est transmis, mais le socle
récupère le moteur à partir de la configuration de Matomo (`MYSQL_8_0`), de sorte que le champ ne change pas le
moteur — et son option `POSTGRES` serait de toute façon incorrecte pour Matomo. Les noms sous lesquels Matomo lit sa
connexion (`MATOMO_DATABASE_HOST`, `_USERNAME`, `_DBNAME`, `_PASSWORD`) sont fixés dans
le `main.tf` du wrapper ; les champs `db_*_env_var_name` appartiennent au groupe 0 et ne sont pas transmis, de sorte qu'aucun alias ne peut
être ajouté depuis le formulaire. *Code uniquement.*

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service
dédiés au renouvellement (environ 4 minutes).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# The database and user the foundation really created
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep -v _schema
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"

# The names Matomo reads them under
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 MATOMO_DATABASE_
```

Attendez-vous à une base de données et un utilisateur nommés d'après le service, et `MATOMO_DATABASE_HOST` = l'IP privée
(Matomo communique avec MySQL sur TCP ; `enable_cloudsql_volume = false`).

**Où Matomo conserve le mot de passe.** Matomo lit les paramètres de connexion, y compris le
mot de passe, à partir de `[database]` dans `/var/www/html/config/config.ini.php` sur le partage NFS. Le
script de démarrage y écrit le mot de passe actuel à chaque démarrage, de sorte qu'un mot de passe pivoté prend effet au
démarrage suivant du conteneur.

Effectuez la rotation de bout en bout, sur un déploiement de lab avec une sauvegarde :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version `ENABLED` avec la précédente
`DISABLED`. *Vérifié sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md), Lab 12), et sur
`Odoo_CloudRun` pour PostgreSQL ; non relancé
sur Matomo.* Connectez-vous ensuite à Matomo et ouvrez un rapport. **Un `200` sur `/` ne suffit pas** — la
page de connexion peut s'afficher sans la base de données. Si Matomo affiche une erreur de base de données, placez le nouveau
mot de passe (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) dans
`password = ` sous `[database]` dans `config.ini.php` sur le partage (depuis n'importe quel job ou pod GKE qui
le monte), ou désactivez la rotation. *Non testé sur Matomo.*

#### Pour aller plus loin {#explore-further-10}

- Lisez les paramètres stockés sans le mot de passe : la section `[database]` de `config.ini.php`
  nomme la même base de données et le même utilisateur que le socle a créés.
- Modifiez `db_name` avec n'importe quelle valeur et faites un apply : le plan ne montre aucun changement de base de données.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau
  mot de passe dans Secret Manager tandis que la base de données conserve l'ancien, et le
  `config.ini.php` de Matomo détient une troisième copie. Récupérez la situation en relançant le job idempotent `db-init`
  (`gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`),
  qui définit le mot de passe de l'utilisateur à partir du secret actuel, puis vérifiez `config.ini.php` comme ci-dessus.
- **Ne modifiez pas `database_type`** bien qu'il soit proposé avec `POSTGRES` et `NONE` : il ne
  change pas le moteur, et Matomo ne prend en charge que MySQL.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---


### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents autour de Matomo sans perdre le
> job `db-init` essentiel du module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié qui vérifie la page d'accueil de Matomo · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste de jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les usages courants incluent la configuration de la base de données Matomo et la configuration initiale. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "wp-install", image = "matomo:latest", command = ["wp", "core", "install"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Oui | Liste de tâches planifiées récurrentes déployées sous forme de jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, la planification au format cron, les limites de ressources et les montages de volumes NFS ou GCS optionnels. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "wp-backup", schedule = "0 2 * * *", image = "matomo:latest", command = ["wp", "db", "export"] }]. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after db-init; mount_nfs mounts the share at nfs_mount_path
    name = "lab-marker", description = "Write a marker to the NFS share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u > /var/www/html/tmp/lab-marker.txt && echo 'lab init job ran' && cat /var/www/html/tmp/lab-marker.txt"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "status-check", schedule = "*/30 * * * *", image = "curlimages/curl:8.10.1"
  # a literal URL: Cloud Run does not expand $(VAR); -f makes an HTTP error fail the job
  args = ["-fsS", "-o", "/dev/null", "<your-service-url>/"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-status-check` ainsi que le déclencheur du planificateur (scheduler), et exécute
la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute: the latest execution succeeded (curl -f fails the job on any HTTP error)
gcloud run jobs executions list --job="$SERVICE-status-check" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.failedCount)"
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-marker` après `db-init` ; le planificateur est `ENABLED` avec votre expression cron ; et l'exécution manuelle a réussi. *Vérifié sur `Odoo_CloudRun` et sur WordPress (voir le [lab WordPress](Wordpress_CloudRun.md), Lab 13) ; non réexécuté sur Matomo.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- **Un vrai job Matomo :** une entrée cron utilisant l'image `matomo` avec `mount_nfs = true` et `args = ["php", "/var/www/html/console", "core:archive"]` pré-générerait les rapports au lieu de les générer lorsqu'un utilisateur les consulte. *Code uniquement ; le point d'entrée de l'image est contourné, testez-le donc d'abord sur un déploiement de lab.*
- Une requête vers `/` constitue du trafic entrant : un cron plus fréquent qu'environ toutes les 15 minutes
  maintient chaud un service à mise à l'échelle à zéro (scale-to-zero) et le facture comme si `min_instance_count = 1`.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** des éléments intégrés `db-init` et `matomo-setup`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer la même tâche.
- `script_path` est relatif au répertoire du module, tel qu'indiqué.
- Les jobs d'initialisation contournent le point d'entrée (entrypoint) de l'image ; ce sont de simples conteneurs exécutant votre commande.
- **Sur un tout nouveau déploiement, le partage est encore vide lorsque les jobs d'initialisation s'exécutent** (Cloud Run les exécute avant que le service n'existe), de sorte qu'un job écrivant dans `/var/www/html` y crée des fichiers avant que Matomo n'y soit copié. Quelques fichiers sont sans conséquence ; n'écrivez jamais `matomo.php` ou `config/` depuis un job.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

L'élément `db-init` par défaut du module revient ; vos jobs et le déclencheur sont supprimés. Le fichier marqueur reste dans le répertoire `tmp/` de Matomo sur le partage ; il pèse quelques octets.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Matomo et comprendre pourquoi la sonde de démarrage (startup) doit rester généreuse, obtenir un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter les sondes actives · créer un test de disponibilité sur `/` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Cloud Run, qui détermine quand le conteneur Matomo est prêt à recevoir du trafic après son démarrage. Cloud Run ne route pas les requêtes vers l'instance tant que cette sonde n'a pas réussi. Matomo nécessite un failure_threshold généreux pour permettre au point d'entrée de l'image de peupler la racine des documents et la connexion à la base de données lors du premier démarrage. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 40 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run, qui vérifie périodiquement si le conteneur Matomo en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Utilise la racine de l'application comme point de terminaison de vérification de santé ; Matomo répond 200 une fois installé. Exemple : \{ enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application Matomo depuis plusieurs emplacements mondiaux. Déclenche une alerte si le point de terminaison devient inaccessible. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "matomo-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 120, failure_threshold = 3
}
```

Les sondes réellement appliquées par ce module sont `startup_probe` (TCP sur le port 80, première vérification immédiate, puis jusqu'à 600 vérifications espacées de 1 s — soit dix minutes) et `liveness_probe` (HTTP `/`, première vérification après 300 s, toutes les 60 s, trois échecs). La fenêtre de démarrage existe pour la copie initiale de Matomo sur NFS : la description de `startup_probe` dans le module indique qu'un seuil plus bas a tué le conteneur au milieu de la copie et a corrompu le partage, et le journal des tests Cloud Run note que l'augmentation de `failure_threshold` de 20 à 40 est la solution et ne doit pas être modifiée. **Seule la sonde de vivacité est modifiée dans ce lab.** `startup_probe_config` et `health_check_config` sont déclarées mais ne sont pas lues ici.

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

Attendu : la sonde de démarrage inchangée (`tcpSocket`, `failureThreshold: 40`) ; la sonde de vivacité affiche `path: /` et `periodSeconds: 120` ; un test de disponibilité `$SERVICE-uptime-check` sur `/` pointant vers l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-matomo-request-volume`. *Tests de disponibilité et politiques d'alerte vérifiés sur `Odoo_CloudRun` ; non réexécutés sur Matomo.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- **Ne réduisez jamais `startup_probe.failure_threshold` ou `period_seconds`.** Sur un partage neuf, le conteneur copie Matomo sur NFS pendant la majeure partie de cette fenêtre ; une sonde qui abandonne le tue en plein milieu de la copie, et l'arborescence partielle est ignorée à chaque démarrage ultérieur (Tâche 5).
- `/` renvoie 200 pour la page de connexion sans prouver que la base de données
  fonctionne. Le texte de formulaire de Matomo pour `liveness_probe` accepte un 302 sur `/` ; les sondes de Cloud Run acceptent n'importe quel
  2xx, surveillez donc une sonde qui commence à échouer après un changement de configuration qui ajoute une
  redirection.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à Matomo concernant Redis (il est activé par défaut), comment
> la définition d'un mot de passe modifie ce comportement, et constater que Matomo n'utilise rien de tout cela.

**Vous allez :** lire les variables Redis injectées · changer le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis). Ce groupe se trouve à la position 21 dans le formulaire de Matomo, à l'écart des autres paramètres de stockage du groupe 11.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis comme backend de cache d'objets Matomo. Lorsque cette option est vraie, configurez redis_host et redis_port pour pointer vers votre instance Redis. Fortement recommandé pour les déploiements Matomo de production afin de réduire la charge sur la base de données et d'améliorer les temps de chargement des pages grâce à la mise en cache persistante des objets. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Matomo pour la mise en cache des objets. Requis lorsque enable_redis est vrai. Laissez vide pour utiliser la configuration Redis par défaut. Remplacez par un hôte Redis externe tel qu'une instance Memorystore (par ex. « 10.0.0.5 », « redis.example.internal »). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. Matomo l'utilise pour se connecter pour les opérations de cache d'objets (par ex. « 6379 »). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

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
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.
- **Matomo n'utilise pas Redis ici.** `enable_redis` utilise `true` par défaut et son texte de formulaire qualifie
  Redis de « backend de cache d'objets Matomo », mais rien ne configure Matomo pour l'utiliser : Matomo lit les backends
  de cache et de session depuis `config.ini.php`, et le module n'y écrit aucun paramètre Redis
  (la configuration de Matomo déclare `enable_redis`, `redis_host` et `redis_port` et ne les utilise
  jamais). Vérifiez avec
  `grep -i redis /var/www/html/config/config.ini.php` depuis n'importe quel élément qui monte le partage — attendez-vous
  à ne rien trouver. Utiliser Redis impliquerait d'utiliser les propres paramètres de cache Redis de Matomo dans `config.ini.php`.
  *Code uniquement.*
- Définir `enable_redis = false` est sans danger pour Matomo et supprime la dépendance au Redis de la machine virtuelle NFS ;
  cette option n'est laissée active ici que parce qu'il s'agit de la valeur par défaut.

*Les variables injectées ont été vérifiées sur `App_CloudRun` ; non réexécutées sur Matomo.*

#### Rétablir {#revert-13}

```hcl
enable_redis = true      # the module default
redis_port   = "6379"
redis_auth   = ""
```

Le secret d'authentification est supprimé et les variables reviennent à leurs valeurs de base.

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
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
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

*La journalisation d'audit et le chemin de contournement VPC-SC ont été vérifiés sur `App_CloudRun` ; non réexécutés sur Matomo.*

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente en bonne santé) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs de l'instance min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** (Mettre à jour) ; le nouveau tag est mis en miroir et une nouvelle révision est déployée avec un nouveau serveur Apache et PHP — accompagné de la nouvelle version de Matomo, que le job `matomo-setup` installe en premier (Lab 3). Mettez à niveau Matomo lui-même à l'aide de son outil de mise à jour : **Administration → System → Updates**, qui s'exécute au sein du service. Sauvegardez d'abord la base de données (Lab 7). *Comportement du produit Matomo ; code uniquement.*

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait` (il définit le mot de passe de l'utilisateur Matomo à partir du secret actuel ; vérifiez ensuite `config.ini.php`, Lab 12). Les jobs d'initialisation avec `execute_on_apply = true` se relancent également à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée disposant généralement uniquement d'une IP privée, utilisez **Cloud SQL Studio** dans la console (la base de données et l'utilisateur préfixés par le locataire issus du Lab 12, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user=<db-user>` fonctionne également. Les tables de Matomo sont préfixées par `matomo_`.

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou 404 du trafic entrant (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Code 200 mais l'application est cassée :** `/` renvoie 200 pour la page de connexion sans toucher à la base de données. Connectez-vous et ouvrez un rapport pour vous assurer que Matomo fonctionne.
- **« Il semble que l'outil composer ne soit pas encore installé » (It appears the composer tool is not yet installed) ou fichiers manquants :** la copie sur le disque partagé a été interrompue. Redémarrez le service ; le script de démarrage copie à nouveau le programme et conserve `config.ini.php`, les plugins et les données.
- **« Matomo n'est pas prêt » (Matomo is not ready - 503) :** `config/config.ini.php` est manquant ou incomplet. La sonde de santé redémarre le conteneur après quelques minutes, et le script de démarrage restaure le fichier à partir de sa copie chiffrée dans la base de données. Si le problème persiste, recherchez les lignes contenant `[matomo-setup] STOPPED` dans les journaux.
- **Avertissement « Untrusted host » :** vous avez accédé à Matomo sur un hôte que le déploiement n'a pas enregistré — l'autre formulaire `run.app` ou le nom d'hôte de l'équilibreur de charge. Ajoutez-le aux hôtes approuvés (Lab 10).
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant modifié `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-init`. Matomo affiche la connexion échouée sous forme de page d'erreur de base de données (`SQLSTATE[HY000]` / `Access denied`) ; comparez le mot de passe dans `config.ini.php` avec le secret (Lab 12).
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **La révision ne devient jamais prête lors du tout premier déploiement :** la copie sur NFS peut approcher la fenêtre de dix minutes de la sonde de démarrage. Ne raccourcissez pas la sonde (Lab 14) ; si un premier démarrage est interrompu, recherchez une copie partielle telle que décrite ci-dessus.
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/` (Lab 14). Sans test de disponibilité : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** les données de Matomo résident dans MySQL et sa configuration sur NFS ; des rapports qui disparaissent indiquent un problème avec la base de données, une erreur 503 « Matomo n'est pas prêt » indique un problème avec le partage (ci-dessus).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges propres à
chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Matomo pour les tâches 3 à 6 {#matomo-specific-notes-for-tasks-36}

- **Le partage NFS est l'installation.** `/var/www/html` contient le code, les plugins et `config/config.ini.php` de Matomo
  (les paramètres de base de données et `salt` qui signe les jetons). Conservez une copie
  de `config.ini.php` avec vos exports de base de données (Lab 7), et ne modifiez jamais `enable_nfs` ni
  `nfs_mount_path` (Lab 11).
- **Le premier démarrage est lent.** La copie de Matomo vers un partage vide prend quelques minutes. Une
  copie interrompue est terminée au démarrage suivant.
- **Propriétaire.** Le déploiement crée le propriétaire `admin` ; le mot de passe se trouve dans Secret Manager (Tâche 2).
- **Mises à niveau.** Une version plus récente de `application_version` met à jour le programme et la base de données. La version majeure
  suivante nécessite `allow_matomo_major_upgrade = true` (Lab 3).
- **Archivage des rapports.** Aucun job planifié n'exécute `core:archive` de Matomo ; les rapports sont générés lorsque
  quelqu'un les consulte, au cours de cette requête. Un site très fréquenté peut nécessiter une tâche cron (Lab 13).
- **Suppression.** La destruction du déploiement supprime la base de données et les buckets
  (`force_destroy`). Effectuez d'abord un export (Lab 7) si vous avez besoin des données.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. (ex. : "Matomo : Déployer la plateforme d'analyse web Matomo sur Google Cloud Run avec Cloud SQL géré, un réseau sécurisé et un mise à l'échelle sans serveur.") |
| `module_documentation` | `"https://matomo.org/docs/installation/"` | **Non** | URL menant vers la documentation externe de ce module. Affichée dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. (ex. : 'https://matomo.org/docs/') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | see `variables.tf` | **No** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (e.g., ["Cloud Run", "Cloud SQL (MySQL 8.0)", "Secret Manager"]) |
| `credit_cost` | `75` | **No** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (p. ex., 100) |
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
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Matomo sous son propre compte de service afin qu'aucune autre application ne puisse lire son mot de passe de base de données |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage/la description de l'application, modifier `application_version` et observer la mise à jour de Matomo |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le CPU et la mémoire, supprimer le démarrage à froid (cold start) de Matomo et répartir le trafic entre des révisions qui partagent une même racine de documents NFS |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et ajouter la connexion Google en amont de la page de connexion de Matomo |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Backup & Maintenance | Reprogrammez la sauvegarde de la base de données, effectuez-en une à la demande, visualisez son contenu et suivez la procédure de restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant Matomo, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Vérifier que le partage NFS est la racine de documents de Matomo, prouver que l'installation survit à une nouvelle révision et ajouter un bucket avec un montage GCS Fuse |
| Lab 12 — Base de données backend | Trouver la base de données de Matomo et les noms sous lesquels elle la lit, identifier les champs inactifs et comprendre pourquoi la rotation des mots de passe nécessite de la prudence sur Matomo |
| Lab 13 — Jobs et tâches planifiées | Ajoutez votre propre job après le job intégré `db-init` et ajoutez un job planifié |
| Lab 14 — Observabilité et santé | Lire les sondes de Matomo (et comprendre pourquoi la sonde de démarrage ne doit pas être raccourcie), créer un test de disponibilité et une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir quelles variables Redis le module injecte (activées par défaut) et constater que Matomo ne les utilise pas |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
