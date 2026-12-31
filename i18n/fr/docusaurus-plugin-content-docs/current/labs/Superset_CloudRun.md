---
title: "Superset sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Superset sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Superset_CloudRun.md @ ce7fdd13 sha256:050f33a459ef -->

# Superset sur Cloud Run — Guide de lab {#superset-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Superset_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1–2) environ 45–60 minutes, la plus grande partie étant consacrée à l'attente du build de l'image, de Cloud SQL et des deux jobs d'initialisation ; chaque lab de fonctionnalité 10–40 minutes ; l'ensemble des labs de bout en bout environ 7–8 heures.

Apache Superset est une plateforme open-source d'exploration et de visualisation de données : SQL Lab, graphiques et tableaux de bord reposant sur les bases de données que vous y connectez. Le module **Superset on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) écoutant sur le port **8088**, avec sa propre base de données de métadonnées dans Cloud SQL pour PostgreSQL 15. C'est une fine surcouche. Les éléments spécifiques à Superset proviennent de la configuration applicative partagée de Superset :

- une **image personnalisée** construite avec Cloud Build à partir de `FROM apache/superset:<application_version>` (par défaut `latest`, ce qui signifie `6.1.0`), qui ajoute le driver PostgreSQL `psycopg2-binary` (l'image amont allégée n'en intègre aucun), un `superset_config.py` et un point d'entrée. Le point d'entrée construit `SQLALCHEMY_DATABASE_URI` à partir des variables `DB_*` de la plateforme — un URI de socket Unix lorsque `DB_HOST` est le chemin `/cloudsql/…`, TCP sinon — et démarre Gunicorn avec 4 workers × 20 threads ;
- deux secrets générés : `SUPERSET_SECRET_KEY` (clé de signature de session Flask, également utilisée pour chiffrer les mots de passe des bases de données que vous connectez) et le mot de passe du premier administrateur ;
- deux jobs d'initialisation : `db-init` (`postgres:15-alpine`) crée le rôle de base de données et la base de données, puis `app-init` (l'image Superset) exécute `superset db upgrade`, crée l'utilisateur `admin` et exécute `superset init` ;
- un bucket `data` (`gcs-<service>-data`) que Superset lui-même ne lit ni n'écrit jamais.

Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun. Tout l'état de Superset (utilisateurs, tableaux de bord, graphiques, requêtes enregistrées, définitions de connexion) réside dans la base de données de métadonnées PostgreSQL. Redis est **désactivé** par défaut (`enable_redis = false`) ; Superset met alors en cache dans la mémoire de chaque instance et le conteneur exécute uniquement le serveur web Gunicorn. Avec Redis activé (Lab 21), chaque conteneur exécute également un worker Celery, qui prend en charge les requêtes SQL Lab asynchrones, les miniatures et le préchauffage du cache à partir de la file d'attente. Les alertes et rapports (Alerts & Reports) ne sont pas disponibles dans les deux cas : ils nécessitent un navigateur, que l'image ne possède pas, et aucun process beat n'est présent.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités de graphiques de Superset. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez une référence avec les valeurs par défaut et vérifiez-la, y compris
  la première connexion en tant qu'utilisateur `admin`. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployez Superset avec les valeurs par défaut, connectez-vous en tant qu'utilisateur `admin` et trouvez toutes les ressources créées | 45–60 min | Référence (une instance chaude) | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez Superset sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Restriction unique : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionnez le CPU et la mémoire, ajoutez une deuxième instance chaude, comprenez pourquoi Superset n'a pas besoin de CPU toujours actif ici et répartissez le trafic entre les révisions | 30–40 min | Oui (instance plus grande / supplémentaire) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôlez qui peut accéder à l'URL `run.app` et protégez Superset avec la connexion Google | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammez la sauvegarde de la base de données de métadonnées, effectuez-en une à la demande et observez ce qu'une restauration lit | 20–30 min | Faible | Un dump de votre choix à restaurer (optionnel) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placez Superset derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajoutez des buckets et un point de montage GCS Fuse, et prouvez qu'un tableau de bord survit à une nouvelle révision car il réside dans PostgreSQL | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouvez la base de données de métadonnées et les identifiants de Superset, ajoutez des alias de variables d'environnement, effectuez la rotation automatique du mot de passe et ajoutez votre propre job d'initialisation sans perdre celui de Superset | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajoutez un job Cloud Run planifié qui vérifie régulièrement l'endpoint de santé de Superset | 20 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajustez les sondes de Superset (et découvrez quels champs de sonde sont actifs), créez un test de disponibilité et une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Activez Redis pour les caches de Superset, observez les variables qu'il lit et la façon dont plusieurs sites partagent le Redis du tenant | 15–20 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Superset depuis la plateforme RAD, connectez-vous en tant que premier administrateur et localisez toutes les ressources qu'il provisionne.
- Expliquer où Superset conserve son état, quel secret détient le premier mot de passe administrateur et ce que font les deux jobs d'initialisation.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes
  de service partagés dont dépend ce module). Vous n'avez pas besoin de le
  déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et, sinon, le provisionne avant ce module
  (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
```

`SERVICE`, `SERVICE_URL` et les noms des secrets sont découverts après le déploiement (tâche 1). Le service est nommé `superset` + `tenant_id` + un hash de 8 caractères (par exemple `supersetdemo1a2b3c4d`), et la base de données, son utilisateur, les jobs et les buckets portent son nom.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Superset (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, comme la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme build l'image Superset avec Cloud Build, crée le mot de passe de la base de données, les secrets `SUPERSET_SECRET_KEY` et du mot de passe administrateur, exécute `db-init` (rôle de base de données et base de données) puis `app-init` (`superset db upgrade`, `superset fab create-admin`, `superset init`), et démarre le service. Sur Cloud Run, les jobs d'initialisation se terminent avant que le service ne soit créé. Les premiers déploiements prennent environ **25–40 minutes** (Cloud SQL et le build de l'image pèsent le plus lourd ; les deux sont plus rapides lorsque `Services_GCP` fournit déjà la base de données et que l'image de base est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~superset" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   KEY_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~superset-key" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~superset-admin-password" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   echo "DB secret: $DB_SECRET"; echo "Key secret: $KEY_SECRET"; echo "Admin secret: $ADMIN_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

La configuration de base avec les valeurs par défaut : 2 vCPU / 2 GiB (`container_resources`), **une instance de secours (warm instance)** (`min_instance_count = 1`, car Superset met 30 à 60 s à démarrer) et au maximum 5, une facturation du CPU basée sur les requêtes (`cpu_always_allocated = false`), un délai d'expiration des requêtes de 600 s, le socket Cloud SQL monté sur `/cloudsql`, Redis et NFS désactivés, et un bucket, `gcs-$SERVICE-data`. Les sondes de démarrage et de vivacité appellent `/health` (démarrage : délai initial de 60 s, 12 × 10 s ; vivacité : toutes les 30 s).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/login/"   # expect 200: the sign-in page
   ```

   `/health` est ce que les sondes de démarrage et de vivacité appellent. Elle indique que Gunicorn et l'application Flask sont opérationnels ; elle n'interroge **pas** la base de données de métadonnées, de sorte que la connexion (étape 3) constitue la véritable vérification de la base de données.

2. Récupérez le mot de passe du premier administrateur. Le job `app-init` crée l'utilisateur **`admin`** (e-mail `admin@superset.local`) avec le mot de passe généré dans le secret `secret-<tenant><hash>-superset-admin-password` (sortie `admin_password_secret`) :

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

3. Ouvrez `$SERVICE_URL/login/` et connectez-vous en tant que `admin` avec cette valeur. Vous pouvez modifier le mot de passe depuis le menu utilisateur (en haut à droite) ; le secret ne prend pas en compte cette modification.

4. Vérifiez les éléments attribués à Superset lors du démarrage :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_USER','DB_NAME','DB_PASSWORD','SUPERSET_SECRET_KEY','SUPERSET_PORT','SUPERSET_LOAD_EXAMPLES','REDIS_HOST')})"
   ```

   Attendu : `DB_HOST = /cloudsql/<project>:<region>:<instance>`, de sorte que le point d'entrée construit un URI de socket (`postgresql+psycopg2://…@/<db>?host=/cloudsql/…`) et enregistre `Using Unix socket` ; `DB_USER` et `DB_NAME` sont les noms préfixés par le locataire créés par le socle (et non `superset_user` / `superset_db`) ; `DB_PASSWORD` et `SUPERSET_SECRET_KEY` sont des références de secrets ; `SUPERSET_PORT = 8088` ; `SUPERSET_LOAD_EXAMPLES = no` ; et aucun `REDIS_HOST`.

5. Lisez les derniers exécutions des deux jobs d'initialisation :

   ```bash
   for j in db-init app-init; do
     gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-$j\"" \
       --project="$PROJECT" --limit=40 --format="value(textPayload)" | grep -E ">>>|complete|skipping"
   done
   ```

   `db-init` se termine par `Database initialisation complete.` ; `app-init` par
   `Superset initialisation complete.`. Lors d'un nouvel apply, `app-init` affiche
   `Admin user already exists — skipping creation.` — l'administrateur n'est créé qu'une seule fois.

> **Ne partagez pas et ne remplacez pas `SUPERSET_SECRET_KEY`.** Superset signe ses sessions avec cette clé et
> chiffre les mots de passe des bases de données que vous y connectez ; une nouvelle clé les rendrait illisibles.
> Sur un site créé avant que le mot de passe administrateur n'ait son propre secret, le mot de passe du premier administrateur reste
> la valeur de `SUPERSET_SECRET_KEY` jusqu'à ce que vous le changiez dans Superset.

*Le déploiement de référence (service sain avec les valeurs par défaut) correspond à l'enregistrement
du 18/08/2026 ; les détails concernant l'endpoint, la connexion et les journaux des jobs ci-dessus sont lus à partir du
code et des scripts du module, et ne sont pas recopiés de cette exécution.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter
> Superset sous son propre compte de service à moindre privilège au sein d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "analytics" } # lowercase keys/values
dedicated_service_account_id = "superset-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: superset-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~superset-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Superset still starts under the new identity (both secrets and the socket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
```

La nouvelle révision ne devient prête que si le compte dédié peut lire `DB_PASSWORD` et
`SUPERSET_SECRET_KEY` ; connectez-vous une fois de plus pour valider la connexion à la base de données sous ce compte.
*Vérifié sur `Odoo_CloudRun`, Groupe 2 ; non re-exécuté sur Superset.*

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$KEY_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération
  pendant une période calme. La vider ramène Superset sur le compte partagé.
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

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"superset"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et comporter entre 1 et 20 caractères alphanumériques minuscules ou des tirets. (ex. : 'superset', 'analytics') |
| `application_display_name` | `"Apache Superset"` | Oui | Nom explicite de l'application. Affiché dans l'interface de la plateforme, la console Cloud Run et les tableaux de bord de surveillance. (ex. : 'Data Analytics Platform', 'Superset Production') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objet de l'application. Alimente le champ de description du service Cloud Run et la documentation de la plateforme. (ex. : 'Apache Superset - Data Exploration and Visualisation Platform') |
| `application_version` | `"latest"` | Oui | Version de Superset à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '6.1.0', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |

Ce lab utilise `6.1.0`, la version testée que `latest` représente. Vérifiez quelle version vous exécutez actuellement
(**Settings → About**). Si c'est déjà la version 6.1.0, la redéfinir ne change rien : pour observer un build, utilisez
un tag exact plus récent publié pour l'image. Ne rétrogradez pas vers une version plus ancienne. Effectuez d'abord une sauvegarde (Lab 7).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Superset (lab)"                # free text, safe to change any time
application_description  = "Superset lab walkthrough"
application_version      = "6.1.0"                         # same release as latest; a newer exact tag forces a new build + revision
```

**Ce que fait réellement `application_version` ici.** Il **choisit la version de Superset** : c'est le
tag de l'image `apache/superset` à partir de laquelle le build démarre, le tag de l'image construite dans Artifact
Registry et la variable `APP_VERSION`. Une modification déclenche une reconstruction (rebuild) et une nouvelle révision. Un tag
inexistant provoque l'échec du build, et le site en cours d'exécution reste inchangé. Passer à une version plus
récente peut mettre à niveau la base de données de métadonnées, ce qui ne peut pas être annulé sans sauvegarde.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/superset:6.1.0 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 6.1.0

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Reconnectez-vous : la modification de votre mot de passe administrateur effectuée à la tâche 2 est toujours active, car les utilisateurs résident dans la
base de données de métadonnées PostgreSQL, et non dans le conteneur. La nouvelle image a également réexécuté `app-init`
(son script fait partie du job), ce qui réapplique `superset db upgrade` — une opération sans effet (no-op) à moins que la nouvelle
image n'embarque une version plus récente comportant de nouvelles migrations. *Vérifié sur `Odoo_CloudRun`, Groupe 3 ; non re-exécuté sur Superset.*

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et relancez un apply : cela correspond à `6.1.0`, et l'image construite est étiquetée `6.1.0`. Pour distinguer deux builds d'une même version, lisez le **digest** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.
- `latest` signifie `6.1.0`, de sorte que deux builds espacés d'un mois contiennent la même version de Superset. Effectuez
  une sauvegarde (Lab 7) avant tout changement de version : une version plus récente exécute des migrations de schéma sur la
  base de données de métadonnées qu'un retour arrière (rollback) de révision n'annule pas.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche pas d'avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; un changement crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant les anciens orphelins ou en les détruisant.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Apache Superset"` et la description par défaut. Laissez `application_version` à `6.1.0`, ou remettez-le à `latest` (la même version) si vous préférez.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Superset, maintenir une deuxième instancia chaude, comprendre pourquoi il ne nécessite pas de
> processeur (CPU) toujours alloué ici, et déployer en toute sécurité grâce au découpage du trafic.

**Vous allez :** augmenter le CPU et la mémoire · maintenir deux instances chaudes · augmenter le délai d'expiration des requêtes (timeout) · étiqueter et
répartir le trafic entre les révisions · découvrir la configuration du build personnalisé.
**Durée :** 30 à 40 min · **Coût :** oui — la configuration de base maintient déjà une instance chaude ; une instance plus
grande et une seconde instance chaude s'y ajoutent tant qu'elles existent · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez cette valeur sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur de l'application Superset. Utile pour des déploiements progressifs ou des workflows privilégiant l'infrastructure. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. 'custom' (par défaut) effectue le build à partir du Dockerfile situé dans scripts_dir — requis pour ajouter psycopg2-binary et superset_config.py à l'image de base allégée. N'utilisez 'prebuilt' que si vous fournissez une image déjà enrichie via container_image. (ex. : 'prebuilt' ou 'custom') |
| `container_image` | `"apache/superset:latest"` | Yes | URI complet de l'image de conteneur à déployer. La valeur par défaut est l'image officielle d'Apache Superset. Remplacez-la par un URI d'image personnalisé lorsque container_image_source est 'custom' ou si vous utilisez une image hébergée de manière privée (par ex. 'apache/superset:4.1.0', 'us-docker.pkg.dev/my-project/my-repo/superset:v1.0.0'). |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages dans les environnements de production. Désactivez uniquement si l'image est déjà disponible dans un registre privé. |
| `container_resources` | see `variables.tf` | Yes | Limites de ressources CPU et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex. '2000m' = 2 vCPU). memory_limit est spécifié en Mi ou Gi (par ex. '2Gi'). Superset nécessite au moins 2 vCPU et 2 Gi pour un fonctionnement confortable. Exemple : &#123; cpu_limit = "2000m", memory_limit = "2Gi" }. |
| `min_instance_count` | `1` | Yes | Nombre minimal d'instances de conteneur Cloud Run à maintenir actives en permanence. Définissez à 1 ou plus pour éviter les délais de démarrage à froid de Superset (Superset prend environ 30 à 60 s pour s'initialiser). Ne définissez à 0 que dans les environnements de non-production (par ex. 1). |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `5` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coût et empêche un mise à l'échelle incontrôlée. Doit être supérieur ou égal à min_instance_count (par ex. 5). |
| `container_port` | `8088` | Yes | Port TCP sur lequel l'application Superset écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Superset utilise par défaut le port 8088 (par ex. 8088). |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (valeur par défaut pour Superset) (par ex. 'http1' ou 'h2c'). |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide, une mise en réseau améliorée et une compatibilité Linux complète incluant les montages NFS. |
| `timeout_seconds` | `600` | Yes | Durée maximale en secondes que Cloud Run autorise pour qu'une requête unique se termine avant de renvoyer un délai d'attente (timeout) 504. À augmenter pour les requêtes Superset de longue durée ou le rendu de graphiques. Plage valide : 0 à 3600 (par ex. 600). |
| `enable_cloudsql_volume` | `true` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix (sur le chemin cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL. Requis lorsque Superset se connecte à Cloud SQL via un chemin de socket. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. Utilisé uniquement lorsque enable_cloudsql_volume est à true. (par ex., '/cloudsql') |
| `traffic_split` | `[]` | Yes | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la dernière révision. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. (par ex., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run (par ex. &#123; category = "analytics", tier = "frontend" }). |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
container_resources = { cpu_limit = "4000m", memory_limit = "4Gi" }  # 4 Gunicorn workers x 20 threads
min_instance_count  = 2          # two warm instances (baseline is 1)
max_instance_count  = 3
timeout_seconds     = 900        # long SQL Lab queries and chart renders
service_labels      = { tier = "analytics" }
service_annotations = { "lab/owner" = "<your-email>" }
```

`cpu_always_allocated` a pour valeur par défaut `false`, le CPU est donc basé sur les requêtes. Avec les paramètres par défaut, cela suffit : le conteneur exécute uniquement Gunicorn, sans travail entre les requêtes. Avec Redis activé (Lab 21), le conteneur exécute également un worker Celery, et ce worker dispose du CPU uniquement lorsque l'instance répond aux requêtes, sauf si vous définissez `cpu_always_allocated = true`. L'instance chaude (warm) existe pour éviter le démarrage de 30 à 60 s de Superset, et non pour maintenir un travail en arrière-plan en cours d'exécution.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 4000m` (ou `'4'`), `memory: 4Gi`, `minScale: '2'`, `maxScale: '3'`,
`timeoutSeconds: 900`, ainsi que votre libellé et annotation ; `cpu-throttling` reste `true`
(basé sur les requêtes). Confirmez ensuite qu'une instance reste chaude : attendez 20 minutes sans trafic et chronométrez une requête — elle devrait répondre en bien moins d'une seconde au lieu de subir le démarrage de Superset.
*Vérifié sur `Odoo_CloudRun`, Groupe 4 ; non re-exécuté sur Superset.* Les champs de taille atteignent la révision via
`container_resources` ici, là où Odoo utilise `cpu_limit`/`memory_limit` ; *ce mappage est lu
depuis le code de ce module.*

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"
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
- **Le build personnalisé.** `container_build_config` (par défaut `{ enabled = true }`) est fusionné par-dessus
  le build déclaré par la configuration de Superset (Dockerfile `Dockerfile` dans le répertoire
  des scripts Superset, contexte `.`). Les champs non vides que vous définissez l'emportent ; `build_args` sont fusionnés et
  `APP_VERSION` est toujours ajouté. Le Dockerfile de Superset déclare un `ARG`, `APP_VERSION`, qui
  choisit la version ; les autres arguments de build n'ont aucun effet sur celui-ci. Lisez les étapes du dernier build avec
  `gcloud builds list --project="$PROJECT" --region="$REGION" --limit=1` et
  `gcloud builds log <build-id> --project="$PROJECT" --region="$REGION"` : vous devriez voir l'étape
  `uv pip install psycopg2-binary`. *Code uniquement.*
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.
- Avec plus d'une instance et sans Redis, chaque instance conserve son propre cache en mémoire, de sorte qu'un graphique peut afficher un résultat mis en cache sur une instance et un résultat frais sur une autre. Le Lab 21 déplace le cache vers Redis.

#### Points de vigilance {#watch-out-for-2}

- Le module présente 2 vCPU / 2 GiB comme le minimum confortable de Superset ; descendre en dessous n'a pas été
  mesuré et risque d'entraîner l'échec de la sonde de démarrage de 180 s de la révision.
- `container_port` doit rester 8088 : le point d'entrée lance Gunicorn sur `SUPERSET_PORT`, que le
  module définit à partir de la même valeur, mais les sondes et les valeurs par défaut de Superset supposent le port 8088.
- `container_image_source = "prebuilt"` avec la valeur par défaut `container_image`
  (`apache/superset:latest`) déploie l'image amont allégée, qui ne comporte pas de pilote PostgreSQL ni
  aucun des câblages de démarrage de ce module. N'utilisez `prebuilt` qu'avec une image que vous avez étendue de la même
  manière.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14 ; revenir à 0
  le supprime, et chaque démarrage à froid coûte alors les 30 à 60 s de démarrage de Superset.

#### Rétablir {#revert-2}

```hcl
container_resources = { cpu_limit = "2000m", memory_limit = "2Gi" }
min_instance_count  = 1
max_instance_count  = 5
timeout_seconds     = 600
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et revient à une instance chaude.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Superset et exiger une
> connexion Google avant que quiconque n'affiche la page de connexion de Superset.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'all' pour autoriser le trafic Internet public, 'internal' pour restreindre au VPC, ou 'internal-and-cloud-load-balancing' en cas d'utilisation d'un équilibreur de charge Google Cloud (Google Cloud Load Balancer) en façade. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant du service Cloud Run est acheminé via le réseau VPC. Utilisez 'ALL_TRAFFIC' pour acheminer tout l'égresse via le VPC, ou 'PRIVATE_RANGES_ONLY' pour n'acheminer que le trafic IP privé via le VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification d'identité Google avant que les utilisateurs ne puissent accéder à Superset. Utilise l'intégration IAP native de Cloud Run. Recommandé pour les déploiements internes ou réservés aux administrateurs. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via IAP. S'applique uniquement lorsque enable_iap est défini à true. Utilisez le format 'user:email@example.com'. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés à accéder à l'application via IAP. S'applique uniquement lorsque enable_iap est défini à true. Utilisez le format 'group:name@example.com'. (par ex., ['group:analytics@example.com']) |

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
curl -s "$SERVICE_URL/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/login/` renvoie 200. *Vérifié sur `Odoo_CloudRun`, Groupe 5 ; non réexécuté sur Superset.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Superset.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoquant et aucun `allUsers`.
- **Protections, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne soit modifié. C'est délibéré : activer IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Superset joignable par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Superset — y compris les connexions
  aux sources de données que vous ajoutez — via le VPC et Cloud NAT. Choisissez cette option lorsqu'une source de données
  met sur liste blanche une adresse d'égresse fixe (voir le `nat_static_ip_count` de Services_GCP). Vérifiez que le service
  renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ;
  page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; page 404 propre à Superset =
  chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une étape de connexion en amont de Superset ; Superset exige toujours sa propre authentification en aval.
  La protection IAP au moment du plan a été vérifiée sur `Odoo_CloudRun` (Groupe 5) ; une connexion IAP complète n'y a pas
  été exécutée (pas de marque OAuth), ni sur Superset.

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
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour les configurations Superset non sensibles telles que les indicateurs de fonctionnalités, les niveaux de journalisation ou SUPERSET_LOAD_EXAMPLES. (par ex., &#123; SUPERSET_LOAD_EXAMPLES = "no", LOG_LEVEL = "INFO" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secret Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (par ex., &#123; CUSTOM_SECRET = "my-custom-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez à null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps en secondes à attendre après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. Plage valide : 0–300. (par ex., 30) |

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. Superset ignore les variables `LAB_*` et `API_KEY` ; elles servent uniquement à démontrer la transmission. *Vérifié sur `Odoo_CloudRun`, Groupe 6 ; non réexécuté sur Superset.* La conversion des identifiants en secret a été vérifiée sur `App_CloudRun`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.
- Ne définissez pas `SECRET_KEY`, `SUPERSET_SECRET_KEY`, `DB_*` ou `SQLALCHEMY_DATABASE_URI` ici. Le
  point d'entrée et `superset_config.py` construisent l'URI de la base de données et la clé Flask à partir des
  valeurs injectées ; les surcharger perturbe le démarrage ou remplace la clé qui chiffre les
  mots de passe de vos bases de données connectées.
- Superset lit ses propres paramètres à partir de `superset_config.py` dans l'image, et non à partir de
  variables d'environnement arbitraires. Par conséquent, la plupart des options de Superset ne peuvent pas être modifiées ici ; elles nécessitent une modification de
  ce fichier et un nouveau build.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de la base de données de métadonnées de Superset, en effectuer une à la demande et comprendre ce qu'une restauration lit.

**Vous allez :** modifier le calendrier et la rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun pour le calendrier et la sauvegarde à la demande. Une restauration nécessite un dump PostgreSQL que vous importez vous-même : contrairement à l'application d'exemple du socle, la configuration de Superset ne fournit aucun `backup.sql`, donc rien n'est pré-chargé pour vous dans le bucket de sauvegardes.

La base de données sauvegardée ici est la base de données de **métadonnées** de Superset — utilisateurs, rôles, tableaux de bord, graphiques, requêtes enregistrées et définitions de connexion. Les données contenues dans les bases de données que vous connectez à Superset
n'en font pas partie.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données s'exécute. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS (ex. 7 pour une semaine, 30 pour un mois). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'importation de base de données lors du déploiement. Lorsqu'il est défini à true, le module exécute un job Cloud Run pour restaurer le fichier de sauvegarde spécifié par backup_source. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez « gcs » pour importer à partir du bucket de sauvegardes créé automatiquement, ou « gdrive » pour importer à partir d'un ID de fichier Google Drive. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer (ex. 'sql', 'gz', 'tar'). |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

Laissez `enable_backup_import = false` pour cette étape — il n'y a pas encore de fichier à importer.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cela et conserve les trois plus récentes), ainsi qu'un nouveau fichier dump dans le bucket de sauvegardes après l'export. *Vérifié sur `Odoo_CloudRun`, Groupe 7 ; non re-exécuté sur Superset.* L'export à la demande et l'import n'ont pas été exécutés là-bas ni sur Superset.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, pas un URI, et ce module le transmet bien. Un nom incorrect fait échouer le job d'importation, et l'apply avec lui.
- Un dump de métadonnées restauré dans un **autre** déploiement contient les mots de passe de connexion chiffrés de ce déploiement. Ils ne se déchiffrent qu'avec le même `SUPERSET_SECRET_KEY`. Fournissez-le au nouveau site lors de son **premier** déploiement avec `restore_data_keys = { SUPERSET_SECRET_KEY = "..." }` ; sinon, chaque base de données connectée doit être ressaisie. L'utilisateur admin et son mot de passe proviennent également du dump.
- Un dump provenant d'une version de Superset plus ancienne n'est migré que lorsque `app-init` exécute `superset db upgrade`, ce qui se produit lors de la prochaine **Mise à jour** (Update), et non lors d'un simple redémarrage.
- Un import qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir le Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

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
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé vers le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. S'exclut mutuellement avec github_token. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du déclencheur Cloud Build. Contrôle quelles branches et quels chemins de fichiers activent le build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD des déploiements directs Cloud Build vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

Ce module n'a pas de champ de formulaire pour le mode d'évaluation de la politique : `binauthz_evaluation_mode` est déclaré mais n'est pas transmis (Annexe), de sorte que la politique du projet conserve le mode qu'elle possède ou celui par défaut du socle.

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

Attendez-vous à un déclencheur (trigger) dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et réplica) pour chaque push vers la branche. *Autorisation binaire vérifiée sur `Odoo_CloudRun`, Groupe 8 ; la CI/CD nécessite un dépôt GitHub externe et n'a pas été exécutée là-bas ni sur Superset.* Un dépôt que vous connectez doit contenir un Dockerfile qui construit Superset de la même manière que le fait ce module (pilote, `superset_config.py`, point d'entrée), faute de quoi l'image poussée ne démarrera pas.

#### Pour aller plus loin {#explore-further-6}

- **Barrière de sécurité.** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : le plan échoue avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services d'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont s'exécuté dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le propre bucket `gcs-$SERVICE-data` du module, que Superset n'utilise pas par ailleurs.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. À activer uniquement lorsque les scripts nécessitent des privilèges élevés. |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue bruyamment :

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

**Update**. Crée et exécute le job (~2 à 3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`. *Vérifié sur `Odoo_CloudRun`, Groupe 9 ; non re-exécuté sur Superset.*

Les scripts s'exécutent sur la base de données de **métadonnées** de Superset. Ajouter vos propres tables n'a pas de conséquence, mais n'altérez jamais les propres tables de Superset : `superset db upgrade` est propriétaire de ce schéma.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

**Les deux champs NFS de ce groupe.** `nfs_instance_name` et `nfs_instance_base_name` choisissent quel serveur NFS le module utilise — une VM existante par son nom, ou le nom de base d'une VM créée en mode intégré (inline) lorsqu'aucun serveur `Services_GCP` n'est trouvé. Superset ne monte aucun partage NFS par défaut (`enable_nfs = false`), ils ne comptent donc que si vous activez NFS (Lab 11) ou si vous utilisez le Redis co-hébergé du serveur NFS (Lab 21). Laissez ces deux champs sur leurs valeurs par défaut dans un projet `Services_GCP`, où le serveur partagé est découvert automatiquement.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Superset derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · joindre Superset sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transmission globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une politique de sécurité de pare-feu d'application Web (WAF) Cloud Armor placée devant un équilibreur de charge HTTPS global. Offre une protection contre les menaces du Top 10 de l'OWASP. Lorsqu'elle est activée, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. (par ex., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est à true. (par ex., ['superset.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver la protection de rétention. (par ex., 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag du dépôt Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc aucun effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définir à 0 pour désactiver la suppression basée sur l'âge. (ex. : 30)  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |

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

# Superset through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un bannissement basé sur le taux, et les deux URLs de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun`, Groupe 10 ; non re-exécuté sur Superset.* (XSS/SQLi 403 via le nom d'hôte `nip.io` ; `run.app` 404 par conception).

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `superset.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["superset.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/login/" | grep -i location`.
- Vérifiez le comportement du CDN sur un contenu statique : copiez n'importe quel chemin `/static/…` depuis le code source de la page de connexion et
  exécutez `curl -sI "https://$LB_HOST/<static-path>" | grep -i -E "age|cache"` sur des requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, connectez-vous via le nom d'hôte de l'équilibreur de charge, et non via l'URL `run.app` fermée. L'option `superset_config.py` de Superset active `ENABLE_PROXY_FIX` pour le protocole, de sorte que les redirections générées par Superset (par exemple après la connexion) conservent `https://`.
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

> **Objectif :** ajouter des buckets et un point de montage GCS Fuse, et prouver la durabilité du contenu de Superset.

**Vous allez :** ajouter un bucket et activer le versionnement pour le bucket `data` du module · monter un bucket avec GCS Fuse · créer un tableau de bord et prouver qu'il survit à une nouvelle révision.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. Définissez sur false pour ignorer la création des buckets lorsque ceux-ci sont gérés en externe. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom, une classe de stockage, le versionnement, des règles de cycle de vie et des contrôles d'accès. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `gcs_volumes` | `[]` | **Non** | Liste de buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Nécessite l'environnement d'exécution gen2. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage, et active le chiffrement CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et accorde à l'identité de service Artifact Registry le rôle de chiffreur/déchiffreur. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data", versioning_enabled = true },        # keep (and version) the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry with the same name
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

Superset n'a pas de point de montage par défaut, il n'y a donc rien à reformuler dans `gcs_volumes`. Il ne lit également jamais le point de montage : cette étape illustre le câblage, et non une fonctionnalité de Superset.

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media`, active le versionnement pour `data` et déploie une nouvelle révision avec le volume. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, and the Cloud SQL volume at /cloudsql
```

**Où réside le contenu de Superset.** Dans Superset, ouvrez **Dashboards → + Dashboard**, donnez-lui un titre et enregistrez-le. Forcez ensuite une nouvelle révision et lisez-le à nouveau :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Rechargez la page **Dashboards** : le tableau de bord est toujours répertorié. Superset conserve les tableaux de bord, les graphiques, les utilisateurs et les requêtes enregistrées dans la base de données de métadonnées PostgreSQL, et non sur le disque du conteneur, de sorte qu'ils survivent aux nouvelles révisions et au remplacement des instances. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.) *Vérifié sur `Odoo_CloudRun`, Groupe 11 ; non réexécuté sur Superset.* (les buckets et le volume GCS). L'affirmation concernant la durabilité de Superset est déduite du code du module, qui ne monte aucun volume persistant et pointe toutes les métadonnées vers Cloud SQL — *non mesuré sur Superset*.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket ainsi que son contenu (la valeur par défaut de `force_destroy` est true). Superset n'utilise pas `data`, mais le Lab 9 le fait.
- `enable_nfs = true` monte le partage NFS partagé sur `nfs_mount_path` ; Superset n'y écrit rien. Ne l'activez que si vous avez besoin du Redis co-hébergé du serveur NFS sans qu'il soit détectable (Lab 21).
- Le cache par instance de Superset (sans Redis) réside en mémoire et est perdu à chaque redémarrage ; cela est attendu et sans conséquence.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media`, retire le point de montage et désactive à nouveau le versionnement sur `data`.
Supprimez le tableau de bord du lab dans Superset si vous n'en voulez pas.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver et utiliser l'identité de base de données de l'application, l'exposer sous les noms attendus par une application et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Superset nécessite PostgreSQL. Utilisez 'POSTGRES_15' pour la dernière version prise en charge. |
| `application_database_name` | `"superset_db"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL pour les métadonnées de Superset. (par ex., 'superset_db', 'superset_prod') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules Socle (Foundations) déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"superset_user"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Superset. (par ex., 'superset_user', 'superset_svc') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules Socle (Foundations) déduisent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie un job automatisé de rotation du mot de passe de la base de données à l'aide de Cloud Run et Eventarc. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer le service Cloud Run (ex. 90). |
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser Superset. Utilisations courantes : migrations de bases de données (superset db upgrade), initialisation de Superset (superset init) et création d'un utilisateur administrateur. |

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

**Update**. Ajoute les alias (nouvelle révision), le job de rotation, le service de répartition (dispatcher), le déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_|APP_PUBLIC_URL"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `MYAPP_DB_HOST = <private IP>` (égal à `DB_IP`). **Ils sont en désaccord intentionnel** : une application connectée à l'alias se connecte via TCP à l'adresse IP privée et a besoin de `sslmode=require` ; celle qui lit `DB_HOST` utilise la socket. `MYAPP_DB_PASSWORD` est une référence de secret. Superset ne lit aucun des alias — son point d'entrée et `superset_config.py` n'utilisent que `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` et `DB_PASSWORD` — ils servent donc uniquement à illustrer le câblage.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez `=== Rotation complete. New=… Old=… ===` et une nouvelle version `ENABLED`, l'ancienne `DISABLED` étant conservée (pour le retour arrière). Connectez-vous ensuite à nouveau à Superset : une connexion réussie lit la base de données de métadonnées (ce que `/health` ne fait pas). Les instances lisent le mot de passe au démarrage, et le job lance lui-même une nouvelle révision (mention `Step 4b` dans ses logs). Pour vérifier une dernière fois avec une autre instance *fraîche*, forcez-en une : appliquez une **Update** avec une modification sans conséquence (par ex. `environment_variables = { ROTATION_CHECK = "1" }`) et reconnectez-vous. *Vérifié sur `Odoo_CloudRun`, Groupe 12 ; non rejoué sur Superset.* (une vraie rotation suivie d'une révision fraîche, sans échec d'authentification).

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `application_database_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé. Un bloc de validation sur une variable ne prouve pas qu'elle est consommée par un composant.
- `database_type = "NONE"` : soumettez-la alors que `enable_cloudsql_volume` est toujours `true` et lisez l'erreur du plan. **N'allez pas plus loin sur Superset** : il ne peut pas fonctionner sans sa base de données de métadonnées, et `db-init` et `app-init` échoueraient face à une base de données qui n'existe plus.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve l'ancien mot de passe. Pour corriger ce problème, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type` sur un déploiement en cours d'exécution.** Le formulaire l'autorise, mais l'image de Superset n'emporte que le pilote PostgreSQL et son point d'entrée (entrypoint) ne construit que des URI `postgresql+psycopg2://`. Par conséquent, tout autre moteur (ou son absence) rendrait le démarrage impossible.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à une défaillance TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Remettez les six champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur (dispatcher), le déclencheur (trigger) et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

#### Ajout de votre propre job d'initialisation (sans perdre celui de Superset) {#adding-your-own-initialization-job-without-losing-supersets}

`initialization_jobs` se trouve dans ce groupe. Les deux jobs propres à Superset, `db-init` et `app-init`, s'exécutent toujours ; votre liste s'ajoute à eux, vous n'avez donc pas besoin de les répertorier. Un job personnel portant le nom `db-init` ou `app-init` **remplace** le job intégré, utilisez donc d'autres noms :

```hcl
initialization_jobs = [
  { name = "lab-marker", image = "alpine:3.19", command = ["/bin/sh", "-c"],
    args = ["echo LAB_MARKER after app-init"], depends_on_jobs = ["app-init"],
    execute_on_apply = true },
]
```

Vérification :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" \
  --format="value(metadata.name)"                          # expect …-db-init, …-app-init, …-lab-marker
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-lab-marker\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"     # expect LAB_MARKER after app-init
```

*Le chaînage d'un job appelant après les jobs du module a été vérifié sur `Odoo_CloudRun`, Groupe 13 (Odoo gère ses jobs dans un groupe différent) ; non rejoué sur Superset.* Rétablissez la situation avec `initialization_jobs = []`, ce qui supprime `lab-marker` ; les deux jobs propres à Superset sont conservés.

Il convient de mentionner deux autres paramètres de ce tableau : `application_database_name` et `application_database_user` sont **inertes**, comme l'indiquent leurs descriptions — `DB_NAME`/`DB_USER` désignent toujours le nom du service. Les scripts de Superset ne se replient sur `superset` que lorsque `DB_*` n'est pas défini, ce qui ne se produit jamais ici.

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter des tâches planifiées parallèlement à Superset à l'aide d'un Cloud Run Job déclenché par Cloud Scheduler.

**Vous allez :** ajouter une tâche planifiée qui appelle le point de terminaison de santé de Superset · l'exécuter à la demande et lire son résultat · la suspendre.
**Durée :** 20 min · **Coût :** faible (une exécution de job par jour) · **Prérequis / configuration externe :** aucun.

**Seul `cron_jobs` figure sur le formulaire de ce module.** Les services frères du socle (`additional_services`) et les sidecars intégrés à la révision (`additional_containers`) sont déclarés dans ce wrapper mais ne sont jamais transmis au socle (Annexe), de sorte que leur configuration n'a aucun effet. Cela inclut la suggestion de la description de `additional_services` concernant les workers Celery ou les planificateurs beat : il n'y a aucun moyen d'en ajouter un en tant que service à part entière via ce module. Pour les requêtes asynchrones, aucun n'est nécessaire : avec Redis activé, chaque conteneur exécute son propre worker (Lab 21).

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `cron_jobs` | `[]` | Oui | Liste de tâches récurrentes planifiées déployées sous forme de Cloud Run jobs déclenchés par Cloud Scheduler. Utile pour le préchauffage du cache Superset, la génération de rapports ou les tâches de nettoyage. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
cron_jobs = [{
  name     = "health-ping"      # job $SERVICE-health-ping, trigger $SERVICE-health-ping-trigger
  schedule = "0 3 * * *"        # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  # %%{ escapes HCL's template syntax; curl receives %{http_code}
  args     = ["curl -sS -o /dev/null -w 'SUPERSET_HTTP=%%{http_code}\\n' --max-time 30 <your-service-url>/health || echo SUPERSET_UNREACHABLE"]
}]
```

Collez le véritable `$SERVICE_URL` à la place de `<your-service-url>`. Le job s'exécute en tant que Cloud Run Job indépendant, et non à l'intérieur de Superset, de sorte qu'il accède à Superset via son URL publique comme n'importe quel autre client.

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Crée le job et son déclencheur de planification ; le service lui-même n'est pas modifié (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
gcloud scheduler jobs describe "$SERVICE-health-ping-trigger" --project="$PROJECT" --location="$REGION" \
  --format="value(schedule,state)"                    # expect 0 3 * * *   ENABLED
gcloud run jobs execute "$SERVICE-health-ping" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-health-ping\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"     # expect SUPERSET_HTTP=200
```

*Les cron jobs planifiés ont été vérifiés sur `Odoo_CloudRun`, Groupe 13 ; non rejoués sur Superset.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur le cron job et confirmez que l'état du planificateur devient `PAUSED` tandis que le job reste exécutable manuellement.
- Un cron job peut exécuter l'interface en ligne de commande (CLI) de Superset en laissant `image` vide (l'image de Superset) — mais le job contourne le point d'entrée de l'image, il n'a donc pas de `SQLALCHEMY_DATABASE_URI` à moins que votre commande ne le construise de la même manière que le fait `Superset_Common/scripts/app-init.sh`. *Code uniquement.*

#### Points de vigilance {#watch-out-for-11}

- Dans les chaînes HCL, `%{` initie une directive de modèle — échappez-la sous la forme `%%{`.
- Les jobs d'initialisation (exécutés une fois par apply, avant le service) se trouvent dans le Groupe 12 — voir le Lab 12. Les cron jobs s'exécutent ici selon un calendrier et ne bloquent jamais l'apply.
- Un test de santé (health ping) provenant d'un cron job compte comme une requête : sur un service à mise à l'échelle à zéro (scale-to-zero), il réveillerait une instance. La configuration de base maintient de toute façon une instance chaude.

#### Rétablir {#revert-11}

```hcl
cron_jobs = []
```

Le job et son déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Superset à son temps de démarrage, configurer un test de disponibilité (uptime check) qui vous alerte par bpeep (pager), et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · identifier les champs de sonde inertes · créer un test de disponibilité (uptime check) sur `/health` · ajouter une alerte sur le volume de requêtes.

**Quels champs de sonde sont actifs.** Quatre champs de sonde apparaissent dans ce groupe. Seuls `startup_probe` et `liveness_probe` atteignent la révision : ils transitent par la configuration de Superset, et le socle récupère ses sondes à partir de celle-ci. `startup_probe_config` et `health_check_config` sont également transmis au socle, mais celui-ci les ignore au profit des valeurs de la configuration — les modifier ne change donc rien. Les valeurs par défaut actives sondent `/health` via HTTP : démarrage après 60 s, toutes les 10 s, 12 échecs autorisés (environ 180 s de budget de démarrage) ; vivacité après 30 s, toutes les 30 s, 3 échecs autorisés.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) de Cloud Run. Superset ayant un temps de démarrage plus long, utilisez des valeurs généreuses pour initial_delay et failure_threshold. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Utilise l'endpoint '/health' de Superset pour vérifier la santé de l'application. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application Superset à partir de plusieurs emplacements mondiaux. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) Cloud Run pour Superset. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Cloud Run pour Superset. Superset nécessite un temps de démarrage plus long. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "superset-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`min_instance_count = 1` constitue déjà la référence (baseline).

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

Attendu : la sonde de vivacité indique `periodSeconds: 60` sur `/health` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/health` par rapport à l'hôte du service (ou au nom d'hôte de l'équilibreur de charge si
le Lab 10 est appliqué) ; une règle `$SERVICE-superset-request-volume`. Dans la console,
**Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques minutes.
*Vérifié sur `Odoo_CloudRun`, Groupe 14 ; non re-exécuté sur Superset.* Les sondes `/health` elles-mêmes ont fait passer la référence Superset du 18-08-2026 à une
révision saine.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` ou `health_check_config` et observez l'absence de changement sur la révision —
  ce qui confirme quels champs sont dynamiques. Modifiez ensuite `startup_probe` (par exemple
  `failure_threshold = 18`) et observez le changement de `startupProbe`. *Inertie lue dans le code
  du socle ; non re-exécuté sur Superset.*

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Ne réduisez pas trop le budget de démarrage en deçà de 180 s : Superset charge l'intégralité de son application Flask dans chacun
  des 4 workers Gunicorn avant que `/health` ne réponde. Un comptage du catalogue a révélé que la plupart des applications lourdes nécessitent
  des budgets similaires ou supérieurs ; un budget trop serré échoue en provoquant un délai d'attente au démarrage avec peu d'éléments dans les logs.
- `/health` prouve que les workers web sont actifs, mais pas que la base de données de métadonnées est joignable — associez
  le test de disponibilité à une véritable connexion occasionnelle après les modifications.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** déplacer les caches de Superset vers Redis, démarrer le worker pour les requêtes asynchrones, voir exactement quels paramètres Redis Superset lit, et voir comment plusieurs sites partagent le Redis du tenant.

**Vous allez :** activer Redis · lire les variables injectées et celles que Superset utilise réellement · voir ce que modifie `redis_auth`.
**Durée :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis ; `enable_redis` ne gère pas les mises à jour sans écrasement, attendez-vous donc à l'avertissement).

**Ce que fait Superset avec Redis.** Le script `superset_config.py` de Superset n'active Redis que lorsque
`REDIS_HOST` est défini. Il lit `REDIS_HOST` et `REDIS_PORT`, les identifiants de connexion (`RAD_REDIS_USERNAME` et
`RAD_REDIS_PASSWORD` pour le Redis partagé du tenant, `REDIS_AUTH` pour un Redis personnel) ainsi que le
premier numéro de base de données du site, `RAD_REDIS_DATABASE`. Le broker Celery utilise cette première base de données ; le
backend de résultats, le cache de métadonnées (préfixe de clé `superset_`) et le cache de résultats de requêtes
(`superset_results_`) utilisent la suivante. `REDIS_CELERY_DB` et `REDIS_RESULTS_DB` remplacent ces deux
numéros. Le script de démarrage
exécute ensuite un worker Celery aux côtés de Gunicorn dans le même conteneur. Le worker prend en charge les requêtes SQL Lab asynchrones,
les miniatures et le préchauffage du cache depuis le broker. Le script surveille les deux processus ; si l'un d'eux
s'arrête, le conteneur redémarre. Avec Redis désactivé (la
référence), aucun worker ne s'exécute et les deux caches sont internes `SimpleCache` (in-process), un par worker Gunicorn. Le wrapper injecte
`REDIS_HOST = redis_host` et le socle remplace ensuite cette valeur par l'adresse de la VM NFS lorsque
`redis_host` est vide.

**Plusieurs sites, un seul Redis.** Le Redis de la VM NFS est **partagé par toutes les applications du tenant**.
Sur le Redis partagé du tenant, chaque site dispose de son propre bloc de dix bases de données : le socle attribue le premier
numéro sous la forme `RAD_REDIS_DATABASE`. Deux sites Superset dans un même tenant conservent par conséquent
des caches et des files d'attente distincts. Sur un serveur de fichiers ne disposant pas encore de ces blocs, ou lorsque `redis_host` est défini, Superset
utilise les bases de données 0 et 1 ; deux sites sur le même serveur les partageraient alors, veillez donc à attribuer au deuxième
son propre serveur Redis. *Ces informations sont déduites du code ; elles n'ont pas été mesurées sur Superset.*

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis pour Superset. Il héberge les caches des tableaux de bord et des requêtes, et constitue la file d'attente des requêtes SQL Lab asynchrones, des miniatures et du préchauffage du cache : un worker dans chaque conteneur les y récupère. Les alertes et les rapports ne sont pas disponibles car ils nécessitent un navigateur dont l'image est dépourvue. Lorsqu'il est défini sur true, configurez redis_host et redis_port avec les coordonnées de votre instance Redis. Chaque conteneur nécessite alors davantage de mémoire : prévoyez 1 Gio de plus. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Superset pour la mise en cache et Celery. Requis lorsque enable_redis est à true. Remplacer par l'IP d'une instance Memorystore en production (par exemple, '10.0.0.5'). |
| `redis_port` | `6379` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par exemple, 6379). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification du serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
container_resources = { cpu_limit = "2000m", memory_limit = "3Gi" }  # 1 GiB on top for the worker
redis_host   = ""      # empty: the foundation fills in the NFS VM's address
redis_port   = 6379
redis_auth   = ""      # only for a Redis of your own — see below
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Une nouvelle révision avec les variables Redis (~2 à 3 min). Le plan échoue si `redis_host` est
vide, qu'aucun serveur NFS ne peut être découvert et que `enable_nfs` est désactivé — il n'y aurait alors aucun hôte
de repli.

#### Étape 3 — Vérifier {#step-3--verify-13}

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

Attendez `REDIS_HOST` = l'IP de la machine virtuelle NFS, `REDIS_PORT = 6379`, `RAD_REDIS_DATABASE` = la première base de données du site, et, lorsque le Redis du tenant a un mot de passe, `RAD_REDIS_USERNAME = default` et `RAD_REDIS_PASSWORD` en tant que référence de secret. `REDIS_URL` est présent également (une référence de secret lorsqu'il contient le mot de passe) ; Superset ne le lit pas.
*Vérifié sur `Odoo_CloudRun`, Groupe 21 ; non re-exécuté sur Superset.* (`REDIS_HOST=10.0.0.2`) ; ce que Superset met ensuite en cache dans Redis est lu depuis sa configuration, *non mesuré sur Superset*.

**À quoi sert `redis_auth`.** Il s'agit du mot de passe d'un serveur Redis personnel (`redis_host`). Sa définition amène le socle à injecter `REDIS_AUTH` sous forme de secret et à cesser d'injecter `REDIS_URL` (vérifié sur `App_CloudRun`, preuve). La configuration de Superset intègre `REDIS_AUTH` dans sa connexion à `REDIS_HOST:REDIS_PORT`. Pour le Redis partagé du tenant, laissez `redis_auth` vide : le socle fournit lui-même ce mot de passe. *Lu depuis le code ; non exécuté sur Superset.*

#### Pour aller plus loin {#explore-further-13}

- **Exécuter une requête de manière asynchrone.** Dans Superset, modifiez la connexion à la base de données et activez **Asynchronous query execution** (Exécution de requêtes asynchrones). Exécutez une requête dans SQL Lab, puis recherchez le worker dans les journaux : `gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100`.
  Le script de démarrage affiche `Starting the Celery worker`. *Lu depuis le code ; non exécuté sur Superset.*
- Avec Redis activé, le même graphique ouvert sur deux instances (Lab 4, `min_instance_count = 2`) est servi à partir d'un cache partagé unique au lieu de deux caches privés.
- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Redis à lui seul ne rend pas une requête asynchrone. L'option **Asynchronous query execution** (Exécution de requêtes asynchrones) doit également être activée pour la connexion à la base de données dans Superset.
- Avec `cpu_always_allocated = false`, le worker ne dispose de processeur que lorsque l'instance répond aux requêtes (Lab 4).
- Les alertes et les rapports restent indisponibles lorsque Redis est activé : l'image ne comporte pas de navigateur et aucun processus beat n'est présent.
- Le cache conserve les résultats de requêtes provenant des bases de données que vous connectez. Sur le Redis partagé du tenant, toute autre application du tenant peut les lire ; utilisez un Redis dédié (`redis_host`) pour les données sensibles.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
container_resources = { cpu_limit = "2000m", memory_limit = "2Gi" }
redis_host   = ""
redis_port   = 6379
redis_auth   = ""
```

Désactivez d'abord **Asynchronous query execution** (Exécution de requêtes asynchrones) sur vos connexions de bases de données : sans Redis, aucun worker ne s'exécute. Superset revient à des caches en mémoire lors de la révision suivante ; les entrées mises en cache restent dans Redis jusqu'à leur expiration.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Lorsqu'elles sont vides, les sous-réseaux sont découverts automatiquement à partir du réseau VPC. (ex. : ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est activée (true), les violations VPC-SC sont consignées dans les logs mais ne sont pas bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs (journaux d'audit Cloud) détaillés pour tous les services GCP pris en charge dans le projet. Recommandé pour les environnements sensibles en matière de conformité. |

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

*Vérifié sur `Odoo_CloudRun`, Groupe 22 ; non re-exécuté sur Superset.* (VPC-SC en mode simulation (dry-run) et journalisation d'audit).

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
   immuable ; le trafic bascule vers la plus récente en bonne santé) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs de l'instance min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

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
- **200 mais l'application est cassée :** `/health` renvoie 200 sans toucher à la base de données de métadonnées — connectez-vous pour prouver le chemin d'accès à la base de données, et lisez le journal du service pour identifier `Using Unix socket` / `Using TCP` ainsi que toute erreur `psycopg2`.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec d'un job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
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

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges
propres à chaque paramètre.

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

### Notes spécifiques à Superset pour les tâches 3 à 6 {#superset-specific-notes-for-tasks-36}

- **Mise à niveau de Superset.** Définissez `application_version` sur une version plus récente (Lab 3). La valeur par défaut `latest` signifie `6.1.0` et ne change pas d'elle-même. Effectuez d'abord une sauvegarde (`$SERVICE-db-export`, Lab 7). `app-init` exécute `superset db upgrade` lors de cette mise à jour (**Update**) ; effectuer ensuite un retour arrière (rollback) de la révision n'annule pas les migrations.
- **Deux jobs, dans l'ordre.** `db-init` crée le rôle et la base de données ; `app-init` effectue la migration, crée `admin` et exécute `superset init`. Les deux sont réexécutés à chaque mise à jour (**Update**) (`execute_on_apply = true`) et sont idempotents. Pour réexécuter l'étape de schéma manuellement : `gcloud run jobs execute "$SERVICE-app-init" --project="$PROJECT" --region="$REGION" --wait`.
- **Verrouillage hors de `admin`.** `app-init` ne réinitialise jamais le mot de passe d'un utilisateur existant (il affiche `Admin user already exists — skipping creation.`). Réinitialisez-le depuis la ligne de commande (CLI) de Superset dans un job ponctuel, ou par l'intermédiaire d'un autre administrateur ; la valeur du secret du mot de passe administrateur ne fait office de mot de passe que jusqu'à ce qu'un utilisateur le modifie.
- **Échecs de la sonde de démarrage (startup probe).** Une révision qui ne devient jamais prête consigne généralement un message `psycopg2.OperationalError` (informations d'identification de la base de données ou socket) ou dépasse le budget de démarrage d'environ 180 s ; lisez `gcloud run services logs read "$SERVICE" …` avant de modifier les sondes.
- **Le travail asynchrone requiert Redis.** Les requêtes SQL Lab asynchrones, les vignettes (thumbnails) et le préchauffage du cache ne s'exécutent qu'avec `enable_redis = true`, lorsque chaque conteneur dispose d'un worker Celery (Lab 21). Si Redis est désactivé, laissez l'option **Asynchronous query execution** (Exécution de requêtes asynchrones) désactivée sur les connexions de bases de données que vous ajoutez.
- **Les alertes et rapports ne sont pas disponibles**, avec ou sans Redis : ils nécessitent un navigateur, que l'image ne possède pas, et aucun processus beat n'est présent.
- **Plusieurs sites Superset dans un même tenant** utilisent chacun leurs propres bases de données sur le Redis partagé (Lab 21).
- **Suppression (tear-down).** La destruction du déploiement supprime la base de données de métadonnées ainsi que l'ensemble des tableaux de bord, graphiques et requêtes enregistrées. Exportez d'abord ce dont vous avez besoin (`$SERVICE-db-export`, ou l'exportation de tableaux de bord propre à Superset), et copiez le bucket de sauvegardes si vous souhaitez conserver les dumps : `gcloud storage cp -r "gs://gcs-$SERVICE-backups" ./superset-backups`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Définissez sur 0 pour désactiver le nettoyage. (ex. : 7) Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_services` | `[]` | Oui | Liste de services Cloud Run supplémentaires déployés parallèlement à l'application Superset principale. À utiliser pour provisionner des workers Celery ou des planificateurs beat en tant que services Cloud Run indépendants. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Superset sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime & Scaling | Dimensionner le CPU et la mémoire, ajouter une deuxième instance chaude, voir pourquoi Superset n'a pas besoin de CPU toujours actif ici, et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant Superset |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Backup & Maintenance | Reprogrammer la sauvegarde de la base de données de métadonnées, en lancer une à la demande et voir ce qu'une restauration lit |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant Superset, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Ajouter des buckets et un point de montage GCS Fuse, et prouver qu'un tableau de bord survit à une nouvelle révision car il réside dans PostgreSQL |
| Lab 12 — Database Backend | Trouver la base de données de métadonnées et les identifiants de Superset, ajouter des alias de variables d'environnement, faire pivoter le mot de passe automatiquement et ajouter votre propre job d'initialisation sans perdre celui de Superset |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Ajouter un job Cloud Run planifié qui vérifie l'endpoint de santé de Superset selon une planification |
| Lab 14 — Observability & Health | Ajuster les sondes de Superset (et voir quels champs de sonde sont dynamiques), créer un test de disponibilité et une règle d'alerte personnalisée |
| Lab 21 — Redis Cache | Activer Redis pour les caches de Superset, voir quelles variables sont lues et comment plusieurs sites partagent le Redis du tenant |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
