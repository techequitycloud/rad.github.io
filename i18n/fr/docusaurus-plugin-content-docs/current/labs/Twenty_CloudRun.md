---
title: "Twenty sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Twenty sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Twenty_CloudRun.md @ ce7fdd13 sha256:77f0307e1636 -->

# Twenty sur Cloud Run — Guide de lab {#twenty-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Twenty_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie est consacrée à l'attente de la construction de l'image, du premier déploiement et de la migration de la base de données de Twenty ; chaque lab thématique dure 10 à 45 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

Twenty est un CRM open source (une alternative auto-hébergée à Salesforce et HubSpot) construit sur NestJS et React, avec PostgreSQL comme système d'enregistrement. Le module **Twenty on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) écoutant sur le port 3000, adossé à Cloud SQL pour PostgreSQL 15. C'est une fine surcouche : les éléments spécifiques à Twenty proviennent de la configuration partagée de l'application Twenty —

- une image personnalisée construite à partir de `twentycrm/twenty:<application_version>` (par défaut `latest`) qui ajoute
  un point d'entrée wrapper. À chaque démarrage, elle assemble `PG_DATABASE_URL` à partir des
  variables `DB_*` de la plateforme (en TCP vers l'IP privée Cloud SQL avec `sslmode=require`, car le
  validateur d'URL de Twenty rejette une URL de socket Unix), définit `SERVER_URL` et `FRONTEND_URL` à
  partir de `CLOUDRUN_SERVICE_URL` injecté par la plateforme, construit `REDIS_URL` à partir de `REDIS_HOST`/`REDIS_PORT`
  s'il n'est pas déjà défini, puis passe le relais au point d'entrée propre de l'image ;
- quatre jobs d'initialisation ordonnés : `db-init` (crée le rôle et la base de données et installe
  `uuid-ossp`, ainsi que PostGIS si disponible), `twenty-migrate` (exécute le point d'entrée propre de Twenty
  avec les migrations activées, `max_retries = 3`), `twenty-verify` (fait échouer le déploiement si le
  schéma `core` de Twenty ne contient aucune table) et `create-admin` (crée le premier administrateur) ;
- deux secrets générés : le secret de l'application, mappé dans le conteneur à la fois comme `ENCRYPTION_KEY` et
  `APP_SECRET`, et le premier mot de passe de `admin@example.com` ;
- un environnement fixe : `DISABLE_DB_MIGRATIONS=true` et `DISABLE_CRON_JOBS_REGISTRATION=true` (le
  serveur ne migre jamais au démarrage — c'est le job `twenty-migrate` qui s'en charge), `STORAGE_TYPE=local` et
  `MESSAGE_QUEUE_TYPE=bull-mq` tant que `enable_redis = true` (valeur par défaut).

Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun. Twenty conserve ses enregistrements dans PostgreSQL. Les fichiers importés (pièces jointes, avatars) vont dans le bucket `gcs-<service>-storage`, qui est monté dans le conteneur par défaut (Lab 11), et Redis est le Redis du serveur NFS partagé.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités CRM de Twenty. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, incluant la création du premier espace de travail et du premier utilisateur. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Twenty avec les valeurs par défaut, se connecter en tant qu'administrateur et trouver toutes les ressources créées | 35–50 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Twenty avec son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Isolation (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire dans la limite minimale de 2 Gio de Twenty, supprimer les démarrages à froid (cold starts) et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant Twenty | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment fonctionne une restauration | 20–30 min | Faible | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Twenty derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Voir le bucket et le point de montage GCS Fuse qui hébergent les uploads de Twenty, ajouter un bucket et un deuxième montage, prouver qu'un fichier uploadé survit à un redémarrage, et voir ce que change `enable_gcs_storage` | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de l'application, y ajouter des alias de variables d'environnement et exécuter une rotation automatique des mots de passe de bout en bout | 30-40 min | Faible | Aucun |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajouter un Cloud Run Job planifié, un service Cloud Run auxiliaire et un sidecar dans la révision, et prouver que le service auxiliaire n'est joignable qu'à travers le VPC | 30–40 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes `/healthz` de Twenty, créer un test de disponibilité sur un chemin effectivement servi par Cloud Run, et ajouter une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte, et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Twenty depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée.
- Expliquer comment le schéma de Twenty est créé par des jobs d'initialisation ordonnés plutôt qu'au démarrage, et vérifier que le job de garde a réussi.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la tâche
  1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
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

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Twenty (Cloud Run)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclut pas, puis builde l'image Twenty dans Cloud Build, crée le mot de passe de la base de données et les deux secrets Twenty, et exécute les quatre jobs d'initialisation dans l'ordre — `db-init`, `twenty-migrate`, `twenty-verify`, puis `create-admin` — chacun attendant que le précédent réussisse. Un job en échec interrompt l'apply avec une erreur. Ce n'est qu'alors que le service est créé ; les migrations ayant déjà eu lieu, le serveur ne migre pas au démarrage. Les premiers deploys prennent environ **25–40 minutes** (Cloud SQL, le build de l'image et `twenty-migrate` monopolisant l'essentiel du temps ; les deux premiers sont ignorés lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~twenty" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La configuration de base par défaut : 1 vCPU / 2 Go (le minimum requis par Twenty pour ses migrations), scale-to-zero (mise à l'échelle à zéro) (`min_instance_count = 0`) jusqu'à 3 instances, facturation du processeur basée sur les requêtes (`cpu_always_allocated = false` ; le worker d'arrière-plan partage le conteneur, de sorte que ses jobs ne s'exécutent que lorsque quelqu'un utilise le site), une sonde de démarrage HTTP sur `/healthz` avec une fenêtre de 12 minutes (délai initial de 120 s plus 40 × 15 s) et une sonde de vivacité HTTP sur `/healthz`, la socket Cloud SQL montée sur `/cloudsql` (Twenty se connecte lui-même en TCP à l'adresse IP privée, voir la Tâche 2), Redis sur le serveur NFS partagé (`enable_redis = true` ; `enable_nfs = false` car le module ne monte aucun partage), le bucket applicatif `gcs-$SERVICE-storage` monté sur `/app/packages/twenty-server/.local-storage` pour les fichiers uploadés (`enable_gcs_storage = false`, `storage_buckets = []`, `gcs_volumes = []`) et le bucket de sauvegardes du socle `gcs-$SERVICE-backups` pour l'export nocturne de la base de données.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Vérifiez les jobs qui ont construit le schéma.** Les trois doivent afficher une exécution réussie :

   ```bash
   for j in db-init twenty-migrate twenty-verify; do
     echo "== $j"
     gcloud run jobs executions list --job="${SERVICE}-$j" --project="$PROJECT" --region="$REGION" \
       --format="table(name,status.succeededCount,status.failedCount,status.completionTime)" --limit=3
   done
   gcloud logging read "resource.type=cloud_run_job AND resource.labels.job_name=${SERVICE}-twenty-verify" \
     --project="$PROJECT" --freshness=2d --limit=20 --format="value(textPayload)" | grep "Verify:"
   ```

   Attendu : `Verify: Twenty schema OK (core has N table(s)).` avec N supérieur à zéro. Cette ligne est affichée par le script de garde du module ; c'est le seul élément de ce lab qui prouve que la base de données n'est pas vide.

2. **Vérifiez que le serveur est sain.** Les sondes appellent `/healthz` directement sur le conteneur. N'utilisez pas `curl` `/healthz` via l'URL `run.app` : le front-end de Cloud Run répond lui-même à ce chemin, ce qui vous renverrait la page `404` de Google alors que le service est parfaitement sain. Lisez plutôt les résultats des sondes dans les logs de la révision et vérifiez que le front-end sert :

   ```bash
   gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=$SERVICE \
     AND textPayload:\"probe succeeded\"" --project="$PROJECT" --freshness=1d --limit=5 \
     --format="value(timestamp,textPayload)"
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
   ```

   La configuration de référence du 18-08-2026 indiquait que le service répondait avec ses valeurs par défaut ; les réponses exactes n'ont pas été conservées, comparez donc les vôtres avec le log de sonde ci-dessus plutôt qu'avec une valeur citée.

3. **Vérifiez ce qui a été transmis à Twenty** (noms uniquement pour les secrets) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DISABLE_DB_MIGRATIONS','STORAGE_TYPE','MESSAGE_QUEUE_TYPE','SERVER_URL','REDIS_HOST','REDIS_URL','CLOUDRUN_SERVICE_URL','DB_HOST','DB_IP','ENCRYPTION_KEY','APP_SECRET')})"
   ```

   Attendu : `DISABLE_DB_MIGRATIONS=true`, `STORAGE_TYPE=local`, `MESSAGE_QUEUE_TYPE=bull-mq`, `SERVER_URL` vide (le point d'entrée le remplit à partir de `CLOUDRUN_SERVICE_URL` au démarrage), `REDIS_HOST` et `REDIS_URL` pointant vers l'adresse IP privée du serveur NFS, `DB_HOST` le répertoire de sockets `/cloudsql/<project>:<region>:<instance>`, `DB_IP` l'adresse IP privée de l'instance, et `ENCRYPTION_KEY`/`APP_SECRET` en tant que références de secret vers le même secret. `PG_DATABASE_URL` n'est pas dans la révision : le point d'entrée le construit au démarrage et enregistre `Twenty: PG_DATABASE_URL constructed` dans les logs.

4. **Connectez-vous en tant qu'administrateur.** Le job `create-admin` crée l'utilisateur `admin@example.com` et un espace de travail nommé "Twenty" avant que le service ne soit créé, afin qu'aucun visiteur ne puisse s'approprier le site. Les **Outputs** (sorties) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui contient le mot de passe :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec ce mot de passe. Vous pourrez ensuite modifier le mot de passe et renommer l'espace de travail dans Twenty.

5. **Découvrez ce que la configuration de base a créé d'autre :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~twenty" --format="value(name)"
   # the DB password plus secret-<tenant><hash>-twenty-app-secret and …-twenty-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Ne faites jamais pivoter la valeur de `…-twenty-app-secret` à la légère.** Twenty l'utilise (comme `ENCRYPTION_KEY`) pour signer les sessions et chiffrer les valeurs qu'il stocke ; une nouvelle valeur déconnecte tous les utilisateurs et peut rendre illisibles les valeurs chiffrées stockées.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Twenty en tant que service account (compte de service) dédié avec le moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires des alertes de surveillance. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par ex., &#123; env = "prod", team = "sales" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "crm" } # lowercase keys/values
dedicated_service_account_id = "twenty-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: twenty-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~twenty-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Twenty still works under the new identity: the new revision passed its /healthz startup
# probe (secrets + database reachable), and the front end serves
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=1 \
  --format="value(metadata.name,status.conditions[0].status)"          # newest revision, True
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret : `gcloud secrets get-iam-policy "$(gcloud secrets list --project="$PROJECT" --filter="name~twenty-app-secret" --format="value(name)" --limit=1)" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; faites-le
  pendant une période creuse. Le vider remet Twenty sur le compte partagé.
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
| `application_name` | `"twenty"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (par ex. 'twenty', 'twenty-prod') |
| `display_name` | `"Twenty CRM"` | Yes | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance. (par ex. 'Twenty CRM', 'Twenty Production') |
| `description` | see `variables.tf` | Yes | Brève description de l'objectif de l'application. (par ex. 'Twenty CRM - Open-source customer relationship management') |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image de conteneur et utilisé pour le suivi du déploiement. Utilisez 'latest' pour la version stable la plus récente ou épinglez une version spécifique. (par ex., 'latest', '0.50.0') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Twenty CRM (lab)"                  # free text, safe to change any time
description         = "Twenty CRM lab walkthrough"
application_version = "<a-twenty-release-tag>"           # was "latest" — forces a new build + revision
```

`display_name` et `description` sont ce que la plateforme et le tableau de bord de surveillance affichent ; le
wrapper les transmet au socle en tant que nom d'affichage et description de l'application, et
aucun d'eux n'atteint Twenty directement. `application_version` est transmis au build de l'image en tant
qu'argument de build `TWENTY_VERSION` (`FROM twentycrm/twenty:${TWENTY_VERSION}`) et étiquette l'image.
Choisissez un tag qui existe sur Docker Hub pour `twentycrm/twenty` et qui **n'est pas plus ancien** que ce
qui tourne actuellement : le job `twenty-migrate` s'exécute à nouveau sur la base de données existante, et Twenty ne
prend pas en charge la rétrogradation de schéma.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** (update) avec le mode avancé. Le changement de version exécute Cloud Build (~5 à 10 min pour l'image de
Twenty), réexécute les quatre jobs d'initialisation (leur configuration a changé) et crée un nouveau
réplica ; les champs de nom mettent à jour le service sur place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/twenty:<tag> (or its @sha256 digest)

# twenty-migrate ran again and the guard still passes
gcloud run jobs executions list --job="${SERVICE}-twenty-verify" --project="$PROJECT" --region="$REGION" --limit=1 \
  --format="value(status.succeededCount,status.completionTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Reconnectez-vous avec l'utilisateur de la tâche 2 : l'espace de travail et ses enregistrements sont toujours là,
car ils résident dans Cloud SQL, et non dans le réplica. *Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-1}

- Remettez `application_version` à `"latest"` et faites un nouvel apply : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute à partir du tag. Lisez plutôt le **digest** de l'image à partir du réplica (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; un changement crée un tout nouveau service, une nouvelle base de données, de nouveaux buckets et secrets, et laisse les anciens orphelins ou les détruit.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Avec `application_version = "latest"`, le point d'entrée désactive `APP_VERSION` avant de démarrer Twenty (Twenty rejette la valeur littérale `latest`) ; avec un tag épinglé, `APP_VERSION` est transmis tel quel.

#### Rétablir {#revert-1}

Restaurez `display_name = "Twenty CRM"` et la description par défaut. Laissez `application_version` sur
le tag épinglé ; revenir à `latest` plus tard ne fait qu'avancer dans le temps, mais n'épinglez jamais un tag plus
ancien que celui qui a déjà migré la base de données.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Twenty, supprimer les démarrages à froid (cold starts) et déployer en toute sécurité avec le
> découpage du trafic (traffic splitting).

**Vous allez :** augmenter le CPU/la mémoire · conserver une instance chaude · étiqueter et répartir le trafic entre les réplicas ·
voir quels champs d'exécution sont actifs et lesquels Twenty ignore.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` avec un CPU toujours alloué facture
une instance en continu (environ 40 $ US supplémentaires par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Twenty. |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur. Twenty nécessite au moins 1 vCPU ; 2 vCPUs recommandés pour la production. (par ex. '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Twenty nécessite au moins 2Gi pour que les migrations TypeORM du premier démarrage se terminent dans un délai raisonnable. (par ex. '2Gi', '4Gi') |
| `cpu_always_allocated` | `false` | Yes | Si défini sur true, le CPU est alloué en tout temps (cpu_idle=false, facturation basée sur l'instance). Le worker d'arrière-plan de Twenty s'exécute dans ce conteneur. Avec les valeurs par défaut (false, et min_instance_count = 0), les workflows, webhooks, ainsi que la synchronisation des e-mails et du calendrier ne s'exécutent que pendant que quelqu'un utilise le site. Définissez ceci sur true et min_instance_count sur 1 pour les maintenir en cours d'exécution en permanence, ce qui coûte plus cher. |
| `min_instance_count` | `0` | Yes | Nombre minimal d'instances de conteneur Cloud Run à maintenir en vie en tout temps. Avec 0 (valeur par défaut), le site passe à zéro et les jobs d'arrière-plan attendent que quelqu'un l'utilise. Définissez 1 en même temps que cpu_always_allocated = true pour les maintenir en cours d'exécution. |
| `max_instance_count` | `3` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. (par ex., 3) |
| `container_port` | `3000` | Yes | Port TCP sur lequel l'application Twenty écoute à l'intérieur du conteneur. Par défaut à 3000. (par ex. 3000) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour une meilleure prise en charge du réseau. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant le renvoi d'une erreur de délai d'attente 504. Plage valide : 0–3600. (ex. 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un sidecar Cloud SQL Auth Proxy dans le service Cloud Run pour des connexions sécurisées par socket Unix vers Cloud SQL. À désactiver uniquement en cas de connexion via TCP avec une IP directe. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez 'custom' pour compiler à partir du Dockerfile inclus via Cloud Build (par défaut), ou 'prebuilt' pour déployer directement une image existante depuis un registre. |
| `container_image` | `""` | Yes | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Twenty par défaut construite par le module. À remplacer lors du déploiement d'une image personnalisée ou pré-mise en miroir. (par ex. 'us-docker.pkg.dev/my-project/my-repo/twenty:0.50.0') |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build et les arguments de build. Définissez enabled = false pour ignorer l'étape de build. |
| `max_revisions_to_retain` | `7` | Oui | Les révisions plus anciennes au-delà de ce nombre sont purgées après chaque apply (0 = ne jamais purger). |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource du service Cloud Run. (par ex., &#123; "run.googleapis.com/cloudsql-instances" = "projet:région:instance" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run. (ex. &#123; category = "crm", tier = "frontend" }) |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run. La somme de toutes les entrées doit être égale à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers où le socket Unix Cloud SQL Auth Proxy est monté. Utilisé uniquement lorsque enable_cloudsql_volume est à true. (par ex., '/cloudsql') |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU, the module's production recommendation
memory_limit         = "4Gi"     # above Twenty's 2 GiB floor
cpu_always_allocated = true      # the background worker needs CPU between requests
min_instance_count   = 1         # background jobs keep running
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600       # long imports and exports
service_labels       = { tier = "crm" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

`container_build_config` décrit l'étape Cloud Build qui produit l'image de Twenty (le
chemin du Dockerfile, le contexte de build et les arguments de build) ; ne touchez à rien — l'argument de build qui
compte, `TWENTY_VERSION`, est défini à partir de `application_version` par la configuration de Twenty.
`max_revisions_to_retain` supprime les réplicas antérieurs aux sept plus récents après chaque apply réussi ;
cela a son importance dans la section Explorer plus loin, où le trafic est épinglé sur un réplica plus ancien.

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

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
  `min_instance_count = 1` : l'instance reste active, mais le CPU est bridé entre les requêtes.
  Le worker d'arrière-plan de Twenty se bloque alors : un workflow que vous lancez ne s'exécute que pendant que des pages sont
  ouvertes. C'est ainsi que se comportent les valeurs par défaut du module.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- Conservez `memory_limit` à 2 GiB ou plus. La note de dimensionnement propre au module fixe ce seuil minimal pour les migrations TypeORM de Twenty ; le serveur partage l'image utilisée par `twenty-migrate`.
- `container_port` doit rester à 3000 — Twenty y écoute.
- `enable_cloudsql_volume` apparaît comme sécurisé lors des mises à jour, et sa description mentionne un sidecar Auth Proxy. Sur Cloud Run, il monte uniquement le socket Cloud SQL ; le point d'entrée de Twenty n'utilise pas non plus ce socket (il se connecte en TCP à `DB_IP` avec `sslmode=require`), ce paramètre ne change donc rien pour l'application.
- `min_instance_count = 1` est ce qui rend un test de disponibilité pertinent (Lab 14) ; sur un service qui monte à zéro, un test considère soit les démarrages à froid comme des pannes, soit maintient une instance chaude de son propre chef.
- Augmenter `max_instance_count` au-delà de 1 ne pose aucun problème pour les sessions et le cache (ils se trouvent dans Redis) ainsi que pour les fichiers importés : chaque instance monte le même bucket (Lab 11).

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "2Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 3
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et arrête la facturation continue (always-on).

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Twenty et exiger une connexion Google avant qu'un utilisateur n'affiche la page de connexion de Twenty.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'all' pour autoriser le trafic Internet public, 'internal' pour un accès réservé au VPC. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle le trafic sortant acheminé via le réseau VPC. Utilisez 'ALL_TRAFFIC' pour acheminer tout le trafic sortant via le VPC, ou 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918 uniquement. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Twenty. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |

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

Définissez ensuite de nouveau `ingress_settings = "all"` et confirmez que `/` dessert à nouveau le front-end de Twenty.
*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été relancée sur ce module.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Twenty.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  le compte de service d'IAP comme invoqueur et aucun `allUsers`.
- **Mesures de protection, sans marque :** configurez `enable_iap = true` sans utilisateurs ou dans un projet dépourvu d'écran de consentement. Le plan échoue avant que quoi que ce soit ne soit modifié. C'est voulu : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Twenty accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Twenty (fournisseurs d'e-mails et de calendrier, webhooks) via Cloud NAT. Vérifiez que le service dessert toujours `/` ; la base de données et Redis utilisent des adresses privées et sont joints via le VPC dans les deux cas.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne (ingress) ; la page `Error 404 (Not Found)!!1` de Google = permission d'invoqueur manquante **ou** chemin géré directement par le front-end, tel que `/healthz` ; toute autre erreur 404 provient de Twenty.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une étape d'authentification en amont de Twenty ; Twenty requiert toujours sa propre connexion en aval.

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
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution (runtime). À utiliser pour la configuration de Twenty telle que SERVER_URL ou STORAGE_TYPE. Pour les valeurs sensibles, préférez secret_environment_variables. (ex. : &#123; SERVER_URL = "https://crm.example.com", STORAGE_TYPE = "local" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association (map) du nom de la variable d'environnement vers le nom du secret Secret Manager. (ex. : &#123; SMTP_PASSWORD = "twenty-smtp-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation de mot de passe avant de redémarrer le service Cloud Run (par ex. 90). |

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure —, et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. Twenty ignore les noms `LAB_*`/`API_KEY` ; ils servent uniquement à démontrer la transmission. *Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

Deux paramètres de ce groupe concernent le mot de passe de la **base de données**, et non vos variables :
`enable_auto_password_rotation` déploie un job de rotation qui écrit un nouveau mot de passe de base de données et resynchronise le rôle de la base, et `rotation_propagation_delay_sec` définit le temps d'attente avant le redémarrage du service. Twenty prend en compte le nouveau mot de passe au redémarrage car son point d'entrée reconstruit `PG_DATABASE_URL` à partir de `DB_PASSWORD` à chaque démarrage. Le Lab 12 exécute une rotation de bout en bout.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.
- `environment_variables` est fusionné **après** la configuration de Twenty, ce qui lui permet de prévaloir. C'est ainsi que vous configurez `SERVER_URL` pour un domaine personnalisé (Lab 10), et c'est aussi un moyen de casser Twenty — par exemple, `DISABLE_DB_MIGRATIONS` ici ne modifie que le serveur, jamais le job `twenty-migrate`.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en effectuer une à la demande et savoir comment en restaurer une.

**Vous allez :** modifier le calendrier de sauvegarde et la rétention · exécuter une sauvegarde à la demande et retrouver le fichier · voir comment fonctionne une restauration et quelle clé elle nécessite.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour les jobs automatisés de sauvegarde de base de données. Laissez vide pour désactiver. (par ex., '0 2 * * *' pour une exécution quotidienne à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **Non** | Exécute le job `$SERVICE-backup-import` pendant l'apply, en restaurant `backup_file` dans une base de données **vide**. Il refuse une base de données qui contient déjà des tables. |
| `backup_source` | `"gcs"` | **No** | Système source pour le fichier de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Attendez-vous au nouveau calendrier, à une unique règle de cycle de vie qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette période et conserve les trois plus récentes), ainsi qu'à un nouveau `backup-<time>.tar.gz`.
Pour interroger directement la base de données, ouvrez **Cloud SQL → votre instance → Cloud SQL Studio** et connectez-vous
à la base de données `$SERVICE` (les tirets deviennent des underscores) en tant qu'utilisateur `$SERVICE` avec le mot de passe issu de
`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`.

*Planning, rétention et exportation vérifiés sur `Odoo_CloudRun`, Groupe 7 ; non relancés sur Twenty.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde effectuée par ce module contient la base de données. Les fichiers importés se trouvent dans le bucket `gcs-$SERVICE-storage` ; le job de sauvegarde les copie dans le dossier `files/` du bucket de sauvegardes. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site contenant déjà des données, l'importation s'arrête et ne modifie rien. Restaurez donc dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

**La clé ne se trouve pas dans la sauvegarde.** Twenty stocke les identifiants des comptes de messagerie et de calendrier connectés ainsi que d'autres valeurs chiffrées sous la clé `ENCRYPTION_KEY`. Le nouveau site doit l'obtenir lors de son **premier** déploiement ; sur un site existant, le paramètre ne change rien. Avec une autre clé, l'importation s'arrête avant de modifier quoi que ce soit. La sortie `data_key_secrets` de l'ancien déploiement nomme le secret ; lisez la valeur avec `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un deuxième déploiement avec **un autre `application_name`**, le `application_version` de l'ancien
   site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne démarre pas Twenty.
   Fournissez-lui l'ancienne clé dès à présent :

   ```hcl
   restore_data_keys = { ENCRYPTION_KEY = "<the old key>" }
   ```

3. Copiez le fichier d'un bucket à l'autre (conservant ainsi sa note relative à la clé). `<NEW_SERVICE>` correspond au nom du service du nouveau
   déploiement :

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"
   gcloud storage rsync -r "gs://gcs-$SERVICE-backups/files" "gs://gcs-<NEW_SERVICE>-backups/files"   # the files from the buckets; leave this out if there is no folder files/
   ```

4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-backup-import` restaure la sauvegarde avant le démarrage de Twenty :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'ancien (**old**) site et ouvrez un enregistrement comportant une pièce jointe. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe présent dans le secret du nouveau site ne fonctionne pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont lues à partir du code ; la restauration n'a pas été exécutée sur Twenty.*

#### Pour aller plus loin {#explore-further-5}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`.
- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non un URI. Un nom incorrect fait échouer le job d'importation, ainsi que l'apply.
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
| `github_token` | `""` | Yes | Jeton d'accès personnel (Personal Access Token) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. (par ex., '87654321') |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du déclencheur Cloud Build. Contrôle quelles branches et quels chemins de fichiers activent le build. |
| `enable_cloud_deploy` | `false` | **No** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Nécessite que enable_cicd_trigger soit à true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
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

Attendez-vous à un déclencheur (trigger) dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) à chaque push sur la branche. *Vérifié sur `App_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étage (stage) possède son propre service, sa propre base de données et ses propres jobs. Pour Twenty, cela signifie que chaque étage exécute ses propres `db-init`, `twenty-migrate` et `twenty-verify` sur la base de données de l'étage.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le propre bucket de sauvegardes du déploiement (`gcs-$SERVICE-backups`), qui existe toujours ; n'importe quel bucket du projet convient.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue bruyamment :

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

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`. Les scripts s'exécutent dans la base de données de Twenty mais ne touchent à aucun des schémas de Twenty. *Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.
- N'utilisez pas ceci pour modifier les schémas `core`/`metadata`/workspace propres à Twenty ; ceux-ci appartiennent au job `twenty-migrate`, qui entrerait en conflit avec vos modifications lors de la prochaine mise à niveau.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Twenty derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui déploie l'équilibreur de charge et redirige le trafic entrant) · indiquer à Twenty sa nouvelle URL publique · y accéder sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend la majeure partie du temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. Lorsque cette option est activée, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages d'adresses IP CIDR autorisées à contourner les restrictions réseau pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le DNS doit être configuré avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag du dépôt Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc aucun effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc aucun effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

L'application web de Twenty appelle l'API à l'adresse `SERVER_URL`, que le point d'entrée récupère depuis l'URL `run.app` de la plateforme — et Cloud Armor bloque l'accès à cette URL pour les navigateurs. Après le premier apply, lisez le nom d'hôte de l'équilibreur de charge (étape 3, première commande) et effectuez un nouvel apply avec :

```hcl
environment_variables = {
  SERVER_URL   = "https://<ip-with-dashes>.nip.io"   # your LB_HOST
  FRONTEND_URL = "https://<ip-with-dashes>.nip.io"
}
```

Une valeur non vide pour `SERVER_URL` empêche le point d'entrée de la remplacer. *Code uniquement* — cela découle du point d'entrée et de la modification du trafic entrant du socle (Foundation) ; cela n'a été exécuté sur aucun module.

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

# Twenty through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                # the front end
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                                    # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux
URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `crm.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["crm.<your-domain>"]` et `SERVER_URL`/`FRONTEND_URL` sur `https://crm.<your-domain>`. Surveillez le certificat à l'aide de `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez le comportement du CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` sur des requêtes répétées ; ce qui peut être mis en cache dépend des en-têtes envoyés par Twenty.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Sans la substitution de `SERVER_URL` ci-dessus, les pages de Twenty se chargent via l'équilibreur de charge mais ses appels d'API se dirigent vers l'URL `run.app` fermée, et l'interface utilisateur indique qu'elle ne peut pas joindre le serveur principal (back end).
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Définissez également `environment_variables = {}` pour que le point d'entrée revienne à l'URL `run.app`.
Le retour arrière (rollback) supprime l'équilibreur de charge, la politique, le certificat et l'IP, et rétablit le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** visualiser le bucket et le point de montage GCS Fuse qui hébergent les fichiers importés de Twenty, ajouter un bucket et un
> second point de montage, prouver qu'un fichier importé survit à un redémarrage, et observer ce que modifie `enable_gcs_storage`.

**Vous allez :** relire le point de montage par défaut · ajouter un bucket et le monter · effectuer une opération de téléchargement, redémarrage et lecture dans Twenty · lire ce qu'injecte `enable_gcs_storage` et ce dont il a encore besoin.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **No** | Liste de buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS). Non requis pour Twenty CRM ; inclus pour assurer la compatibilité de la plateforme. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **No** | Liste de buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **No** | Si défini sur true, crée une clé KMS Artifact Registry et accorde à l'identité de service AR le rôle d'chiffreur/déchiffreur (encrypter/decrypter). |
| `enable_gcs_storage` | `false` | Oui | Bascule le stockage des fichiers de Twenty vers l'API compatible S3 (STORAGE_TYPE=s3) sur le bucket de stockage, qui est toujours créé. Lorsqu'il est activé, définit automatiquement STORAGE_S3_NAME, STORAGE_S3_REGION et STORAGE_S3_ENDPOINT. Fournissez STORAGE_S3_ACCESS_KEY_ID et STORAGE_S3_SECRET_ACCESS_KEY via secret_environment_variables. Lorsqu'il est désactivé, le bucket de stockage est monté sur /app/packages/twenty-server/.local-storage et les fichiers importés y sont conservés, sauf si un autre élément est monté à cet emplacement. |

#### Étape 1 — Configurer {#step-1--configure-9}

La base de référence dispose déjà du bucket d'application `gcs-$SERVICE-storage`, monté avec GCS Fuse
sur `/app/packages/twenty-server/.local-storage`. Twenty y écrit ses fichiers importés. Vous n'avez
rien à configurer pour cela. Ajoutez un bucket supplémentaire et montez-le :

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # creates gcs-<service>-media
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

Votre entrée `gcs_volumes` est ajoutée au point de montage par défaut ; elle ne le supprime pas. Twenty ne
lit pas `/mnt/gcs-media` ; ce montage illustre la fonctionnalité de la plateforme.

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision dotée du volume supplémentaire. Le montage de
`gcs-$SERVICE-storage` est conservé. Durée d'environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-storage at /app/packages/twenty-server/.local-storage,
# gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
```

**Téléchargement, redémarrage et lecture.** Dans Twenty, téléchargez une photo de profil ou joignez un fichier à un enregistrement.
Listez le bucket, redémarrez le service, puis listez à nouveau le bucket et rechargez la page dans Twenty :

```bash
gcloud storage ls -r "gs://gcs-$SERVICE-storage/"        # the uploaded file is listed
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage ls -r "gs://gcs-$SERVICE-storage/"        # the same file is still listed
```

L'image ou la pièce jointe s'ouvre toujours dans Twenty après le redémarrage, car le fichier se trouve dans le bucket et non dans le conteneur. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.) Testé sur un site Twenty réel sur Cloud Run le 25 décembre 2026 : avec l'ancien code, le fichier avait disparu après un redémarrage (HTTP 404) ; avec le montage par défaut, il était toujours présent, identique, après un redémarrage et après un deuxième apply. Ce test ne couvre que le montage par défaut ; une entrée `gcs_volumes` supplémentaire à côté a été vérifiée dans un plan, et non sur un site en cours d'exécution.

#### Pour aller plus loin {#explore-further-9}

- **`enable_gcs_storage = true`** (compatible avec les mises à jour) supprime le montage par défaut et fait basculer Twenty sur son pilote S3 sur le même bucket `gcs-$SERVICE-storage` : `STORAGE_TYPE=s3`, `STORAGE_S3_NAME=gcs-$SERVICE-storage`, `STORAGE_S3_REGION=$REGION`, `STORAGE_S3_ENDPOINT=https://storage.googleapis.com`. Relisez-les avec la commande env-dump de la tâche 2. Le module ne provisionne **aucun identifiant S3** : l'API compatible S3 de GCS nécessite une clé HMAC, que vous devez créer pour un compte de service ayant accès à ce bucket et la transmettre sous les formes `STORAGE_S3_ACCESS_KEY_ID` et `STORAGE_S3_SECRET_ACCESS_KEY` via `secret_environment_variables` (lab 6). *Code uniquement* — aucun module n'a testé ce chemin ; uploadez une pièce jointe dans Twenty et vérifiez qu'elle apparaît dans le bucket avant de vous y fier.
- `manage_storage_kms_iam = true` chiffre les buckets du module avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Le montage par défaut cède la place à tout autre élément situé sur son chemin.** Il est omis lorsqu'une de vos entrées `gcs_volumes`, ou le disque partagé (`enable_nfs` avec `nfs_mount_path`), est monté sur `/app/packages/twenty-server/.local-storage`, ainsi qu'avec `enable_gcs_storage = true`. Les fichiers uploadés résident alors sur ce montage à la place. Vérifié dans un plan, et non sur un site en cours d'exécution.
- **La mise à jour d'un site déployé avant l'existence du montage par défaut entraîne la perte des uploads précédents.** Ces fichiers se trouvent à l'intérieur du conteneur, et la mise à jour le remplace. Rien ne les copie vers le bucket. Téléchargez-les depuis Twenty avant d'appliquer la mise à jour.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).
- `enable_nfs` est désactivé et Twenty n'en a pas besoin. Redis provient du **serveur** NFS exécuté par Services_GCP et non d'un partage monté, de sorte que conserver `enable_nfs = false` n'affecte pas le lab 21.

#### Rétablir {#revert-9}

```hcl
storage_buckets    = []
gcs_volumes        = []
enable_gcs_storage = false
```

Ceci supprime `gcs-$SERVICE-media`. `gcs-$SERVICE-storage` et son montage demeurent.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver et utiliser l'identité de base de données de l'application, l'exposer sous les noms attendus par une application et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Twenty nécessite PostgreSQL. |
| `db_name` | `"twenty"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL PostgreSQL. (ex. : 'twenty') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"twenty"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Twenty. (ex. : 'twenty') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |

#### Étape 1 — Configurer {#step-1--configure-10}

Tout d'abord, trouvez la base de données de Twenty. Le socle nomme à la fois la base de données et son rôle d'après le service (`$SERVICE`, préfixé par le tenant) et non d'après `db_name`/`db_user` : ces deux champs sont transmis au socle et à la configuration de Twenty, mais aucun d'eux ne les utilise pour nommer quoi que ce soit, de sorte que les modifier ne crée rien de nouveau. `database_type` doit rester `POSTGRES_15` — Twenty prend uniquement en charge PostgreSQL.

```bash
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep twenty
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep twenty
```

Les alias ci-dessous sont des champs de câblage de plateforme (groupe 0, définis ici uniquement pour le lab). Twenty n'en lit aucun — son point d'entrée construit `PG_DATABASE_URL` à partir des variables canoniques `DB_*`.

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

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `MYAPP_DB_HOST = <private IP>` (égal à `DB_IP`). **Ils sont en désaccord intentionnel** : une application câblée sur l'alias se connecte via TCP à l'adresse IP privée et a besoin de `sslmode=require` ; celle qui lit `DB_HOST` utilise le socket. Twenty est du premier type même sans l'alias — son point d'entrée voit le répertoire du socket dans `DB_HOST` et se connecte à `DB_IP` avec `sslmode=require` à la place. `MYAPP_DB_PASSWORD` est une référence secrète.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version de `ENABLED` avec la précédente `DISABLED` (conservée pour le retour arrière). Les instances lisent le mot de passe au démarrage ; prouvez donc qu'une *nouvelle* instance utilise le nouveau mot de passe : appliquez une **Mise à jour** avec une modification sans conséquence (par ex. `environment_variables = { ROTATION_CHECK = "1" }`), confirmez que la nouvelle révision est Ready (sa sonde de vivacité a réussi), puis connectez-vous à Twenty et ouvrez un enregistrement — cette requête utilise le mot de passe pivoté. *Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` sur la révision reste inchangé.
- Lisez les privilèges du rôle : le job `db-init` de Twenty fait du rôle le propriétaire de la base de données, lui octroie `CREATEDB` et installe `uuid-ossp` (ainsi que PostGIS lorsque l'instance le propose) en tant qu'utilisateur `postgres`.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve l'ancien mot de passe. Pour corriger ce problème, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** Le formulaire l'autorise, mais Twenty fonctionne uniquement sur PostgreSQL ; tout autre moteur (ou `NONE`) la laisse sans base de données exploitable.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à une défaillance TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Remettez les six champs `*_env_var_name` à `""`, `db_name = "twenty"` et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter des charges de travail à côté du service principal — un job planifié, un service Cloud Run secondaire (sibling) et un sidecar dans la révision — et démontrer comment joindre le service secondaire.

**Vous ferez :** ajouter un job déclenché par Cloud Scheduler · déployer un service secondaire et voir son URL injectée · ajouter un conteneur sidecar · prouver que le service secondaire est joignable depuis l'intérieur du VPC.
**Durée :** 30 à 40 min · **Coût :** faible (un service supplémentaire, passage à l'échelle à zéro) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Le job par défaut crée la base de données et l'utilisateur Twenty. |
| `cron_jobs` | `[]` | Yes | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run additionnels déployés aux côtés de l'application principale. À utiliser pour provisionner des services sidecar ou auxiliaires (le worker d'arrière-plan de Twenty n'en a pas besoin : il s'exécute aux côtés du serveur). Chaque service est déployé en tant que service Cloud Run indépendant au sein du même projet et de la même région. |

#### Étape 1 — Configurer {#step-1--configure-11}

Récupérez d'abord la forme de la future URL du service secondaire : c'est `https://$SERVICE-api-$PROJECT_NUMBER.$REGION.run.app`. Affichez-la et collez-la dans le job cron ci-dessous :

```bash
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
echo "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"
```

Ne touchez pas à `initialization_jobs` dans ce lab — voir *Points de vigilance*.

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

**Update**. Crée le service secondaire, le job cron et son déclencheur de planification, ainsi qu'une nouvelle révision à deux conteneurs du service principal (~4 à 6 min).

#### Étape 3 — Vérifier {#step-3--verify-11}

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

Depuis votre poste de travail, le service jumeau n'est **pas** joignable — il est purement interne : `curl -s -o /dev/null -w "%{http_code}\n" "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"` renvoie 404. Le service jumeau nginx et le sidecar curl sont des substituts ; Twenty ignore `API_URL`. *Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-11}

- Définissez `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` (la valeur par défaut), faites un nouvel apply et relancez le job : il affiche désormais `SIBLING_HTTP=404`. L'URL injectée est le nom d'hôte `run.app` public du service secondaire ; par conséquent, avec l'acheminement (egress) vers des plages privées, l'appel n'entre jamais dans le VPC et le service secondaire interne le rejette.
- Définissez `paused = true` sur le job cron et confirmez que l'état du planificateur devient `PAUSED` tandis que le job reste exécutable manuellement.

#### Points de vigilance {#watch-out-for-11}

- **Les jobs de `initialization_jobs` s'exécutent aux côtés des quatre jobs de Twenty** (`db-init` → `twenty-migrate` → `twenty-verify` → `create-admin`). Un job portant le même nom **remplace** le job intégré : un nouveau déploiement pourrait alors se retrouver sans schéma ni administrateur, et un déploiement existant pourrait perdre son étape de migration lors de la prochaine mise à niveau.
- Les tâches cron s'exécutent ici selon un planning et ne bloquent jamais l'apply.
- Le worker d'arrière-plan de Twenty ne nécessite aucun service supplémentaire : il s'exécute aux côtés du serveur dans le même conteneur.
- `additional_services` héritent de `cpu_always_allocated` ; avec un processeur toujours actif (always-on), ils ont besoin d'au moins 1000m/512Mi (les valeurs par défaut).
- Dans les chaînes HCL, `%{` initie une directive de modèle — échappez-la sous la forme `%%{`.
- Un sidecar avec `mount_nfs = true` monte le partage à **son propre** `nfs_mount_path` (par défaut `/data/db`), et non au chemin du conteneur principal.

#### Rétablir {#revert-11}

```hcl
additional_services   = []
additional_containers = []
cron_jobs             = []
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
```

Le service jumeau, le job et le déclencheur sont supprimés, et la révision principale revient à un seul conteneur.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** analyser les sondes de Twenty et les dimensionner par rapport à son démarrage, configurer un test de disponibilité qui vous alerte sur un chemin réellement desservi par Cloud Run, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/` · ajouter une
alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est nécessaire — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). L'endpoint /healthz de Twenty confirme que le serveur est prêt. Les migrations s'exécutent dans leur propre job avant le démarrage du service. La fenêtre est de 12 minutes (délai initial de 120s + 40 × 15s). Cloud Run effectue des vérifications pendant 10 minutes au maximum, de sorte que les 120 premières secondes constituent une attente fixe à chaque démarrage. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `startup_probe_config` | voir `variables.tf` | Yes | Autre configuration de sonde de démarrage utilisant le format d'objet structuré. Prend le pas sur startup_probe lorsque les deux sont définies. |
| `health_check_config` | see `variables.tf` | Yes | Configuration alternative de la sonde de vivacité utilisant le format d'objet structuré. A priorité sur liveness_probe lorsque les deux sont définis. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à Twenty. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "twenty-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`startup_probe` et `liveness_probe` sont les paramètres des sondes actives : la configuration de Twenty transmet les deux au socle, et toutes deux appellent le `/healthz` de Twenty sur le port 3000. La fenêtre de 12 minutes de la sonde de démarrage (startup) concerne uniquement le démarrage du serveur : les migrations de Twenty s'exécutent en amont dans le job `twenty-migrate`. Cloud Run effectue des vérifications pendant 10 minutes au maximum, de sorte que les 120 premières secondes constituent une attente fixe à chaque démarrage ; Twenty a besoin d'à peu près autant de temps de son côté. **`uptime_check_config` a pour valeur par défaut le chemin `/healthz`**, qui est le chemin à éviter pour un test externe (voir *Points de vigilance*) ; définissez `/` comme indiqué ci-dessus.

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

Résultat attendu : les deux sondes sur `/healthz`, la sonde de vivacité avec `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-twenty-request-volume`. Dans la console, **Monitoring → Tests de disponibilité** (Uptime checks) indique que le test réussit depuis plusieurs régions en quelques minutes. *Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- **Ne pointez pas un test de disponibilité vers `/healthz`, le chemin par défaut du module.** Le frontal de Cloud Run répond lui-même à `/healthz` avec la page 404 de Google, si bien qu'un test externe échouerait indéfiniment alors même que le service est sain. Les sondes ne sont pas affectées : elles atteignent directement le conteneur.
- Ne réduisez pas la fenêtre de la sonde de démarrage à quelques secondes : un serveur démarré sur un schéma en cours de mise à niveau nécessite des minutes, et l'échec d'une sonde de démarrage laisse la révision précédente en service sans afficher d'erreur sur la page.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/healthz" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis et l'impact de la configuration d'un mot de passe.

**Vous allez :** lire les variables Redis injectées · définir `redis_auth` et observer ce qui est ajouté, ce qui est supprimé et comment le point d'entrée de Twenty compense.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis pour Twenty. Requis dans Twenty v0.4+ : le stockage des sessions et du cache est codé en dur pour utiliser Redis, de sorte que Twenty ne pourra pas démarrer sans une connexion Redis valide. Valeur par défaut : true. Lorsqu'il est défini sur true, MESSAGE_QUEUE_TYPE bascule sur bull-mq et la VM NFS est utilisée comme hôte Redis sauf si redis_host est défini explicitement. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Lorsque enable_redis = true et que ce paramètre est défini, l'hôte spécifié est utilisé. Lorsque enable_redis = true et que ce champ est laissé vide, l'adresse IP de la VM NFS de la plateforme est utilisée comme hôte Redis (nécessite enable_nfs = true). (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Port TCP du serveur Redis. Utilisé uniquement lorsque enable_redis est défini sur true. (ex. : '6379') |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification du serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

Twenty ne peut pas fonctionner sans Redis (ses sessions et son cache l'utilisent), veillez donc à ce que le port pointe vers le bon serveur — un paramètre `redis_port` incorrect génère une révision qui ne valide jamais sa sonde de démarrage.
Modifiez uniquement le mot de passe :

```hcl
enable_redis = true
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

Le serveur Redis de la VM NFS partagée n'a pas de mot de passe, de sorte que Twenty enverra un mot de passe dont le serveur n'a pas besoin. Le fait que le client Redis de Twenty tolère ou non ce comportement n'a pas été mesuré sur ce module ; si la nouvelle révision ne passe pas à l'état Ready, la précédente continue de servir — effectuez un retour arrière.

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
| set | `REDIS_HOST`, `REDIS_PORT` = 6379, `REDIS_AUTH` comme référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.
Lorsque `redis_auth` est défini, le point d'entrée de Twenty construit lui-même `REDIS_URL` sous la forme `redis://:<password>@<host>:<port>` et journalise `Twenty: REDIS_URL constructed from REDIS_HOST` :

```bash
gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=$SERVICE \
  AND textPayload:\"REDIS_URL constructed\"" --project="$PROJECT" --freshness=1h --limit=3 --format="value(textPayload)"
```

*Vérifié sur `App_CloudRun`* pour ce que le socle injecte ; l'étape de construction d'URL de Twenty relève *uniquement du code*.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.
- Pointez `redis_host` vers une instance Memorystore sur le même VPC pour doter Twenty d'un serveur Redis non partagé avec les autres applications du tenant.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- **Ne définissez pas `enable_redis = false` pour Twenty.** Cela bascule `MESSAGE_QUEUE_TYPE` sur `pg-boss` et supprime toutes les variables Redis, alors que Twenty a toujours besoin de Redis pour ses sessions et son cache et ne démarrera pas sans lui.
- Le serveur Redis de la VM NFS est partagé par toutes les applications du tenant. Les clés de Twenty partagent son espace de clés avec elles.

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
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Yes | Lorsque cette valeur est à true, les violations de VPC-SC sont journalisées mais ne sont pas bloquées. Définissez-la à false pour appliquer activement le périmètre. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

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

Comparez avec les sorties (outputs) du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement produit, pas ce qui a été demandé. Fiez-vous à la sortie (output) et à la liste des périmètres, pas à l'entrée. *Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
   immuable ; le trafic bascule vers la plus récente qui est en bonne santé) :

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

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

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

2. **Monitoring** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des règles d'alerte (alert policies) sur le processeur et la mémoire lorsque le monitoring est configuré (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 4, Lab 14) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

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
- **La page se charge mais l'interface indique qu'elle ne peut pas joindre le serveur (back end) :** vérifiez d'abord que `twenty-verify` est passé (Tâche 2) — une base de données vide produit exactement cela ; vérifiez ensuite que `SERVER_URL` est l'URL que vous consultez (Lab 10).
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec d'un job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Un job dans `initialization_jobs` portant le nom d'un job intégré le remplace (Lab 13).
- **Service frère injoignable (`404` de l'intérieur) :** `additional_services` sont des services internes uniquement et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (lab 13).
- **L'application a perdu son URL Redis :** la définition de `redis_auth` retire `REDIS_URL` ; le point d'entrée de Twenty la reconstruit à partir de `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` (Lab 21).
- **Le test de disponibilité (uptime check) échoue sur un service sain :** il sonde `/healthz` par l'intermédiaire du frontal (front end) ; utilisez `/` (Lab 14). Le chemin `uptime_check_config` par défaut du module est `/healthz`. Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Des pièces jointes manquent après un redémarrage :** vérifiez ce qui est monté sur `/app/packages/twenty-server/.local-storage` (la commande Verify du Lab 11). Les fichiers téléchargés avant la mise à jour qui a ajouté le point de montage se trouvaient à l'intérieur du conteneur et sont perdus (Lab 11).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges propres à chaque
paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | `01-create.sql` local, `02-insert.sql` (les copies du bucket vont avec le bucket de sauvegardes) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 11 | Une clé HMAC que vous avez créée pour `enable_gcs_storage` | `gcloud storage hmac delete <access-id>` après l'avoir désactivée |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Twenty pour les Tâches 3–6 {#twenty-specific-notes-for-tasks-36}

- **Les mises à niveau passent par les jobs, pas par le serveur.** Le service s'exécute avec `DISABLE_DB_MIGRATIONS=true` ; un nouveau `application_version` est migré par `twenty-migrate` avant que la nouvelle révision ne démarre. Après tout changement de version, vérifiez que la dernière exécution de `twenty-verify` a réussi (Tâche 2, étape 1) avant de faire confiance à la nouvelle révision.
- **Base de données vide sur un service sain** (`relation "core.keyValuePair" does not exist` dans les journaux, "Unable to Reach Back-end" dans l'interface) : la migration ne s'est pas exécutée. `twenty-verify` existe pour faire échouer le déploiement dans ce cas ; si vous le voyez toujours, relancez la migration et la protection (guard) :

  ```bash
  gcloud run jobs execute "${SERVICE}-twenty-migrate" --project="$PROJECT" --region="$REGION" --wait
  gcloud run jobs execute "${SERVICE}-twenty-verify"  --project="$PROJECT" --region="$REGION" --wait
  ```

  Le repli (fallback) manuel documenté consiste à définir `DISABLE_DB_MIGRATIONS = "false"` dans `environment_variables`, à laisser une révision démarrer et migrer, puis à le supprimer à nouveau.
- **Le mot de passe généré ne permet pas de se connecter :** c'est le *premier* mot de passe. Le déploiement ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans Twenty.
- **Redis est obligatoire.** Une révision qui ne devient jamais Ready avec des erreurs de connexion Redis dans ses journaux signifie que l'hôte Redis est incorrect ou inaccessible — vérifiez `REDIS_HOST` (Tâche 2, étape 3) par rapport à l'adresse IP du serveur NFS ; ne "corrigez" pas cela en définissant `enable_redis = false` (Lab 21).
- **La connexion à la base de données sur Cloud Run** s'effectue en TCP vers `DB_IP` avec `sslmode=require`, choisi par le point d'entrée car Twenty rejette une URL de socket. Si le point d'entrée journalise `Detected Unix socket DB_HOST, using TCP via DB_IP: <not set>`, l'adresse IP privée n'a pas été injectée — vérifiez que l'instance Cloud SQL possède une adresse IP privée sur le réseau Services_GCP.
- **Le travail en arrière-plan ne s'exécute pas.** Le worker s'exécute aux côtés du serveur. Recherchez `ERROR: the background
  worker ended` dans les journaux du service et, si des jobs doivent s'exécuter alors que personne n'utilise le site, définissez `cpu_always_allocated = true` et `min_instance_count = 1` (Lab 4).
- **Le nettoyage (tear-down)** supprime la base de données et tous les espaces de travail qu'elle contient. Effectuez d'abord un export (Tâche 3, étape 6) et copiez-le hors de `gcs-$SERVICE-backups`, qui est supprimé avec le déploiement.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement (par ex. 100). |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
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
| Lab 2 — Deployment Environment & Isolation | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez Twenty sous son propre compte de service au lieu de celui partagé par le client (tenant) |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime & Scaling | Dimensionnez le processeur et la mémoire dans la limite minimale de 2 Go de Twenty, supprimez les démarrages à froid (cold starts) et répartissez le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôlez qui peut accéder à l'URL `run.app` et ajoutez la connexion Google en amont de Twenty |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment fonctionne une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placez Twenty derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Visualisez le bucket et le point de montage GCS Fuse qui hébergent les fichiers téléchargés de Twenty, ajoutez un bucket et un second point de montage, prouvez qu'un fichier téléchargé survit à un redémarrage, et voyez ce que modifie `enable_gcs_storage` |
| Lab 12 — Database Backend | Trouvez la base de données et les identifiants de l'application, ajoutez des alias de variables d'environnement pour ceux-ci et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Ajoutez un Cloud Run Job planifié, un service Cloud Run secondaire et un sidecar dans la même révision, et prouvez que le service secondaire n'est accessible que par le VPC |
| Lab 14 — Observability & Health | Lisez les sondes `/healthz` de Twenty, créez un test de disponibilité sur un chemin réellement desservi par Cloud Run, et ajoutez une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir exactement quelles variables Redis le module injecte, et comment la définition de `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
