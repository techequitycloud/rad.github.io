---
title: "Saleor sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Saleor sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Saleor_CloudRun.md @ ce7fdd13 sha256:8bbc91bffbfb -->

# Saleor sur Cloud Run — Guide de lab {#saleor-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Saleor_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, dont une grande partie d'attente pour le build d'image et les jobs de base de données ; chaque lab de fonctionnalité 15 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Saleor est une plateforme e-commerce headless open-source axée sur les API : les produits, la tarification, les paniers, le tunnel d'achat, les commandes, la gestion des commandes (fulfilment) et les paiements sont exposés via une API GraphQL, et les opérateurs travaillent dans un **Dashboard** (tableau de bord) monopage distinct. Le module **Saleor on Cloud Run** exécute l'API Saleor (Django, servie par uvicorn sur le port **8000**) en tant que service Cloud Run connecté à Cloud SQL pour PostgreSQL 15 via la socket Cloud SQL sur `/cloudsql`. Il s'agit d'un wrapper léger : les éléments spécifiques à Saleor proviennent de la configuration partagée de l'application Saleor (`Saleor_Common`) :

- une image personnalisée construite `FROM ghcr.io/saleor/saleor:<version>` (`latest` correspond à `3.23`), dont le point d'entrée assemble `DATABASE_URL` à partir des variables `DB_*` de la plateforme (le format de socket sur Cloud Run), construit les adresses Redis pour le cache et la file d'attente, garantit l'existence d'un superutilisateur et démarre un **worker Celery avec le planificateur (beat) en arrière-plan** dans le même conteneur avant de passer la main à uvicorn — c'est pourquoi le module utilise par défaut un processeur toujours alloué ;
- deux jobs d'initialisation qui s'exécutent avant la création du service : `db-init` (crée le rôle et la base de données) et `db-migrate` (exécute les migrations Django avec l'image de l'application, après `db-init`) ;
- trois secrets générés : `SECRET_KEY`, `RSA_PRIVATE_KEY` (signe les jetons d'accès JWT de Saleor) et `DJANGO_SUPERUSER_PASSWORD` ;
- les extensions PostgreSQL `pg_trgm`, `unaccent`, `hstore` et `citext` ;
- un bucket `media` vers lequel Saleor écrit les images de produits via l'API Cloud Storage (`GS_MEDIA_BUCKET_NAME`), sans montage de système de fichiers ;
- le **Dashboard**, la propre image préconstruite `ghcr.io/saleor/saleor-dashboard` de Saleor, en tant que deuxième service Cloud Run `<service>-dashboard` (port 80, trafic entrant public) dont le `API_URL` pointe vers l'adresse `run.app` de l'API augmentée de `/graphql/`.

Tout le reste (réseau, secrets, jobs, sauvegardes, sécurité et surveillance) provient du socle App_CloudRun. NFS est activé par défaut (`/mnt/nfs`), bien que Saleor lui-même n'y écrive rien ; le partage importe car la VM NFS héberge également le Redis du tenant. Redis est activé par défaut : il héberge le cache de Saleor et la file d'attente du worker Celery.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités e-commerce de Saleor. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris une requête GraphQL et une connexion au Dashboard. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Saleor avec les valeurs par défaut, interroger l'API GraphQL, se connecter au Dashboard et trouver toutes les ressources créées | 45–60 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Saleor sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler la version de Saleor (API **et** Dashboard), voir quels champs d'identité sont actifs et tracer la nouvelle image et révision | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le conteneur de l'API, maintenir en vie le worker Celery et le planificateur de Saleor, supprimer les démarrages à froid et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucun
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôlez qui peut accéder à l'URL `run.app` de l'API, ajoutez une authentification Google devant celle-ci et observez l'impact sur le tableau de bord | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données Saleor | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placez l'API Saleor derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN sur un domaine nip.io ou personnalisé — et comprenez pourquoi le tableau de bord perd alors l'accès à l'API | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Trouver où Saleor stocke réellement les médias de produits, prouver que cela survit à une nouvelle révision, et ajouter votre propre bucket et point de montage GCS Fuse | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouvez l'identité de la base de données et les extensions de Saleor, identifiez les paramètres inactifs et exécutez une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajoutez un Cloud Run Job planifié et découvrez comment le module Dashboard associé se connecte | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lisez les sondes de santé `/health/` de Saleor et leur large budget de démarrage, créez un test de disponibilité et une règle d'alerte personnalisée | 20 min | Faible | Aucun
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Trouvez l'instance Redis qui héberge le cache de Saleor et la file d'attente Celery, identifiez les bases de données qui appartiennent à ce site et apprenez quand utiliser la vôtre | 20 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Saleor depuis la plateforme RAD, interrogez son API GraphQL, connectez-vous à son Dashboard et localisez chaque ressource provisionnée par le module.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaissez les paramètres affichés par ce module mais non utilisés, ainsi que ceux dont l'effet dépend du worker Celery colocalisé avec Saleor.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes
  de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la tâche
  1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `PREFIX`, `DASHBOARD`, `DASHBOARD_URL`, `PROJECT_NUMBER` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Saleor (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Vérifiez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous fournissez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image Saleor dans Cloud Build, crée le mot de passe de la base de données et les trois secrets Saleor, exécute `db-init` puis `db-migrate` (l'ensemble complet des migrations Django de Saleor, ce qui prend plusieurs minutes), et crée seulement ensuite le service API et le service Dashboard. Sur Cloud Run, les jobs d'initialisation se terminent avant que le service n'existe, de sorte que l'API ne démarre jamais sur un schéma vide. Les premiers déploiements prennent environ **25–40 minutes** (Cloud SQL, la construction de l'image et les migrations représentent la majeure partie du temps ; Cloud SQL est ignoré lorsque `Services_GCP` le fournit déjà).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~^saleor AND NOT metadata.name~dashboard" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   PREFIX="${SERVICE#saleor}"                     # tenant prefix: <tenant_id><8-char hash>
   DASHBOARD="$SERVICE-dashboard"
   DASHBOARD_URL=$(gcloud run services describe "$DASHBOARD" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "API: $SERVICE ($SERVICE_URL)"; echo "Dashboard: $DASHBOARD ($DASHBOARD_URL)"; echo "DB secret: $DB_SECRET"
   ```

   Si vous avez modifié `application_name`, remplacez `saleor` dans le filtre et dans `PREFIX` par votre nom.

La configuration de base avec les valeurs par défaut : l'API à 2 vCPU / 3 Go avec **un processeur toujours alloué** (pour le worker Celery colocalisé), une mise à l'échelle à zéro (`min_instance_count = 0`), un maximum d'une instance, une sonde de démarrage HTTP sur `/health/` avec une marge d'environ six minutes et une sonde de vivacité HTTP sur le même chemin, la socket Cloud SQL montée à `/cloudsql`, le partage NFS partagé à `/mnt/nfs` (inutilisé par Saleor), le Redis du tenant pour le cache et la file d'attente Celery, et un trafic entrant public (`all`). Buckets : `gcs-$SERVICE-media` (contenu média des produits Saleor), `gcs-$SERVICE-data` de la liste par défaut `storage_buckets` (inutilisé par Saleor), et le bucket de sauvegardes du socle. Le Dashboard tourne à 1 vCPU / 512 Mo, passe à l'échelle à zéro et hérite du processeur toujours alloué de l'API.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que l'API est active et lit sa base de données. `/health/` (avec le slash final) est le chemin des deux sondes ; la requête GraphQL pour le nom de la boutique lit PostgreSQL :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(status.latestReadyRevisionName,status.conditions[0].status)"     # <revision>  True
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health/"                     # expect 200
   curl -s -X POST "$SERVICE_URL/graphql/" -H 'Content-Type: application/json' \
     -d '{"query":"{ shop { name } }"}'; echo                                         # {"data":{"shop":{"name":...}}}
   ```

   Le test précédent a vérifié que le service répondait ; il n'a pas enregistré la réponse GraphQL. La première requête après une période d'inactivité subit un démarrage à froid (l'API lance uvicorn et le worker Celery), prévoyez donc quelques secondes.

2. Lisez la configuration reçue par la révision et l'action de l'entrypoint :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_NAME','DB_USER','DB_PASSWORD','GS_MEDIA_BUCKET_NAME','SALEOR_SUPERUSER_EMAIL','SALEOR_DASHBOARD_URL','ALLOWED_HOSTS','REDIS_HOST','SECRET_KEY','RSA_PRIVATE_KEY')})"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -E "User:|Ensuring superuser|superuser already exists|Redis:|Starting Celery|Starting: uvicorn|celery@"
   ```

   Attendu : `DB_HOST` est le répertoire de sockets `/cloudsql/<project>:<region>:<instance>` (l'entrypoint construit ensuite `DATABASE_URL` au format socket `postgres://…@/<db>?host=/cloudsql/…`) ; `DB_NAME` et `DB_USER` sont le nom du service avec des underscores (pas `saleor_db`) ; `GS_MEDIA_BUCKET_NAME=gcs-<SERVICE>-media` ; `SALEOR_SUPERUSER_EMAIL=admin@example.com` ; `SALEOR_DASHBOARD_URL` est l'URL `run.app` du Dashboard ; `ALLOWED_HOSTS=*` ; `DB_PASSWORD`, `SECRET_KEY` et `RSA_PRIVATE_KEY` sont des références de secrets ; et `REDIS_HOST` est l'adresse du Redis du tenant (Lab 21). Le journal indique quelles bases de données Redis Saleor utilise, l'étape du superutilisateur et le démarrage du worker Celery en arrière-plan avant uvicorn.

3. **Connectez-vous au Dashboard.** Le conteneur crée l'administrateur `admin@example.com` lors de son premier démarrage (l'adresse est la valeur par défaut de la configuration de Saleor — ce wrapper n'expose pas `admin_email`). Son mot de passe est généré et conservé dans Secret Manager ; la sortie du déploiement `admin_password_secret` nomme le secret :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="secret-${PREFIX}-saleor-admin-password"; echo
   ```

   Ouvrez `$DASHBOARD_URL` et connectez-vous. Le Dashboard s'exécute dans votre navigateur et appelle l'API à son adresse `API_URL` (`https://<SERVICE>-<project-number>.<region>.run.app/graphql/`). Une connexion réussie prouve donc que le Dashboard, l'API et la base de données fonctionnent ensemble. Modifiez le mot de passe sur place par la suite. *Le test précédent n'a pas capturé de connexion au Dashboard.* `API_URL` est l'adresse `run.app` calculée, qui peut différer en format de `$SERVICE_URL` ; les deux atteignent le même service.

4. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX-saleor OR name~$SERVICE" --format="value(name)"
   # the DB password plus secret-<PREFIX>-saleor-key, -rsa-key and -admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # db-init, db-migrate, db-export, …
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"         # media, data, backups
   ```

   **Ne faites jamais pivoter `SECRET_KEY` ou `RSA_PRIVATE_KEY` à la légère.** La clé RSA signe tous les jetons d'accès et de rafraîchissement émis par Saleor ; la remplacer déconnecte tout le monde et invalide tous les jetons d'application.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Saleor sous son propre compte de service à moindre privilège au sein d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "commerce" } # lowercase keys/values
dedicated_service_account_id = "saleor-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: saleor-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~saleor-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Saleor still works under the new identity (secrets + database reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health/"   # expect 200
curl -s -X POST "$SERVICE_URL/graphql/" -H 'Content-Type: application/json' -d '{"query":"{ shop { name } }"}'; echo
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret : `gcloud secrets get-iam-policy "secret-${PREFIX}-saleor-key" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte tous les jobs ainsi que le service ; effectuez cette opération pendant une période calme. La supprimer ramène Saleor sur le compte partagé.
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

> **Objectif :** versionner délibérément Saleor, voir quels champs d'identité ce module utilise réellement, et suivre un changement de version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** épingler `application_version` et observer un nouveau build ainsi que deux nouvelles révisions (API et Dashboard) · découvrir quels champs d'affichage sont inactifs · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"saleor"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et comporter de 1 à 20 caractères alphanumériques minuscules ou des tirets (ex. 'saleor', 'crm-app'). |
| `application_display_name` | `"Saleor Application"` | Oui | Nom explicite de l'application. Affiché dans l'interface de la plateforme, la console Cloud Run et les tableaux de bord de surveillance. (ex. 'Customer Portal', 'Saleor Production') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objet de l'application. Alimente le champ de description du service Cloud Run et la documentation de la plateforme. (ex. 'Saleor Application - High-level Python Web framework') |
| `application_version` | `"latest"` | Yes | Tag de version appliqué à l'image conteneur et utilisé pour le suivi du déploiement. Incrémentez cette valeur pour déclencher la construction d'une nouvelle image et une révision. (ex. : 'v1.0.0', 'latest', 'stable') |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `ghcr.io/saleor/saleor` à partir duquel l'image de l'API est construite (l'argument de build
  `SALEOR_VERSION` ; `latest` est traduit en `3.23`). La **même valeur** est également
  le tag d'image du Dashboard, `ghcr.io/saleor/saleor-dashboard:<version>` (`latest` → `3.23`).
  Épinglez un tag qui existe pour les **deux** images ; une version de correctif (patch) du noyau sans image de Dashboard
  possédant le même tag empêcherait le Dashboard de récupérer son image. *Lu dans le code, non mesuré.*
- `application_display_name` est **inactif** : le tableau de bord de surveillance et le titre du service proviennent
  du propre nom d'affichage de la configuration de Saleor, `Saleor`.
- `application_description` devient la description du service, et est également réutilisé comme description
  du job `db-init`. Sa valeur par défaut, "…High-level Python Web framework", décrit Django plutôt
  que Saleor.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version     = "<a newer Saleor release tag published for both saleor and saleor-dashboard>"   # was "latest" (= 3.23)
application_description = "Saleor commerce API (lab)"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Cloud Build reconstruit l'image de l'API, `db-migrate` s'exécute à nouveau sur la nouvelle image (faisant progresser le schéma), et l'API ainsi que le Dashboard obtiennent une nouvelle révision. ~10–20 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud run services describe "$DASHBOARD" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # saleor-dashboard:<your tag>
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-migrate\"" \
  --project="$PROJECT" --limit=40 --format="value(textPayload)" | grep -E "Applying|No migrations"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
```

Vos produits et commandes survivent : ils se trouvent dans Cloud SQL, et les images de produits sont dans le bucket `media`.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_display_name = "Lab Saleor"` et faites apply : rien ne portant ce nom n'apparaît —
  ce qui confirme qu'il est inactif sur ce module.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux sont intégrés
  dans chaque nom de ressource ; une modification crée un nouveau service, une nouvelle base de données, de nouveaux buckets et secrets, et rend les anciens
  orphelins.
- Les migrations Django ne reculent pas. Effectuez une sauvegarde (Lab 7) avant de déplacer
  `application_version`, et ne le rétrogradez pas vers une version antérieure.

#### Rétablir {#revert-1}

```hcl
application_description = "Saleor Application - High-level Python Web framework"
```

Laissez `application_version` sur le tag que vous avez défini : `latest` signifie 3.23, y revenir constituerait donc une
rétrogradation.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner l'API Saleor, maintenir en vie son travailleur Celery colocalisé et son planificateur, supprimer les démarrages à froid (cold starts) et déployer en toute sécurité grâce au découpage du trafic (traffic splitting).

**Vous allez :** augmenter la mémoire · conserver une instance active (warm) pour que le planificateur Celery beat s'exécute entre
les requêtes · étiqueter et répartir le trafic entre les révisions · comprendre pourquoi Saleor doit rester à une seule instance.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` avec un processeur toujours alloué facture
une instance à 2 vCPU 24h/24 · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez cette valeur sur false pour provisionner uniquement l'infrastructure sous-jacente (secrets, stockage, IAM) sans déployer le conteneur de l'application Saleor. Utile pour les déploiements par étapes ou les flux de travail privilégiant l'infrastructure. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour construire une image modifiée à partir du code source à l'aide de Cloud Build. (par ex. 'prebuilt' ou 'custom') |
| `container_image` | voir `variables.tf` | Oui | URI complet de l'image de conteneur à déployer sur Cloud Run. Par défaut, utilise le conteneur hello de Cloud Run pour le provisionnement initial. Remplacez-le par l'URI de votre image d'application Saleor (ex. 'us-docker.pkg.dev/my-project/my-repo/saleor:v1.0.0'). |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages dans les environnements de production. Désactivez uniquement si l'image est déjà disponible dans un registre privé. |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources CPU et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicoeurs (ex. '2000m' = 2 vCPU). memory_limit est spécifié en Mi ou Gi (ex. '2Gi', '3Gi'). Les options facultatives cpu_request et mem_request définissent l'allocation minimale garantie. Saleor exécute 2 travailleurs uvicorn PLUS un processus de travailleur+beat Celery colocalisé dans le même conteneur (voir cpu_always_allocated) — il est confirmé en conditions réelles que même 1Gi/2 vCPU subit des erreurs OOMKills (code de sortie 137) sous la charge combinée de 3 instances de processus Python/Django distinctes. Exemple : &#123; cpu_limit = "2000m", memory_limit = "3Gi" }. |
| `cpu_always_allocated` | `true` | Oui | Lorsque cette option est définie sur true, le conteneur Cloud Run se voit allouer du CPU à tout moment, et pas seulement lors du traitement des requêtes (facturation basée sur l'instance). Le travailleur Celery de Saleor (traitement des files d'attente et planificateur périodique beat) est colocalisé dans le même conteneur que le serveur ASGI — démarré en tant que processus d'arrière-plan par le point d'entrée du cloud aux côtés du travailleur indépendant de toute requête, selon le schéma déjà utilisé pour le 'ak worker' d'Authentik — et nécessite donc un processeur en continu entre les requêtes pour poursuivre son traitement. Activé par défaut ; ne le désactivez (false) que si le travailleur est entièrement désactivé (aucun traitement de tâche asynchrone / d'e-mail / de webhook). |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité en permanence. Définissez sur 0 pour activer la mise à l'échelle à zéro (les instances s'arrêtent lorsqu'elles sont inactives, ce qui réduit les coûts). Définissez sur 1 ou plus pour éliminer les démarrages à froid. (par ex. 0, 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coûts et empêche une mise à l'échelle incontrôlée. Doit être supérieur ou égal à min_instance_count. (par ex. 1, 10) |
| `container_port` | `8000` | Oui | Port TCP sur lequel l'application Saleor écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Doit correspondre au port sur lequel le serveur WSGI/ASGI de Saleor se lie (la commande par défaut de uvicorn écoute sur le port 8000 — confirmé via docker inspect). (ex. 8000) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (par défaut pour la plupart des déploiements Saleor) ou 'h2c' pour HTTP/2 en clair lorsque l'application le prend en charge. (ex. 'http1' ou 'h2c') |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté lors du plan. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes que Cloud Run autorise pour qu'une requête unique se termine avant de renvoyer un délai d'attente (timeout) de 504. À augmenter pour les opérations Saleor de longue durée telles que la génération de rapports ou le traitement de fichiers. Plage valide : 0–3600 (par ex. 300). |
| `enable_cloudsql_volume` | `true` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix (à l'emplacement cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL. Requis lorsque Saleor se connecte à Cloud SQL via un chemin de socket. À désactiver uniquement en cas de connexion via TCP avec une IP directe. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. La configuration de la base de données de Saleor doit référencer ce chemin lors de l'utilisation de connexions basées sur des sockets. Utilisé uniquement lorsque enable_cloudsql_volume a la valeur true (par ex. '/cloudsql'). |
| `traffic_split` | `[]` | Yes | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. Chaque entrée affecte un pourcentage de trafic à une révision spécifique ou à la révision la plus récente. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "saleor-00002", percent = 10 }]. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration avancée de Cloud Run non exposée en tant d'attribut Terraform de premier niveau. (par ex. &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource de service Cloud Run. Celles-ci s'ajoutent à resource_labels et peuvent être utilisées pour l'attribution des coûts au niveau du service ou pour le regroupement opérationnel. (par ex. &#123; category = "production", tier = "frontend" }) |

**Remarques spécifiques au module.**

- `container_resources` est actif : la configuration de Saleor lit ses `cpu_limit` et
  `memory_limit`. Un conteneur exécute uvicorn **et** un worker Celery avec son planificateur beat ; la
  description de la variable elle-même indique que 1 Gio / 2 vCPU ont été tués pour cause de mémoire insuffisante sous cette charge combinée, d'où la valeur par défaut de 3 Gio. Ne descendez pas en dessous.
- `cpu_always_allocated = true` (la valeur par défaut) maintient le processeur (CPU) alloué tant qu'une instance est active, de sorte que
  le worker Celery continue à traiter les requêtes entre deux appels. Il ne maintient **pas** une instance active :
  avec `min_instance_count = 0`, Cloud Run supprime l'instance inactive environ 15 minutes après la
  dernière requête, et à partir de ce moment-là, le planificateur beat et le worker ne s'exécutent plus du tout jusqu'à ce que la
  requête suivante démarre une instance. *Lu dans le code et le comportement documenté de la plateforme ;
  non mesuré sur ce module.*
- **Conservez `max_instance_count = 1`.** Chaque instance démarre son propre worker **avec** `-B` (le planificateur
  beat), de sorte que deux instances planifient chaque tâche périodique deux fois. Le composant jumeau Dashboard utilise le
  même `max_instance_count`.
- `container_port` reste à 8000 (uvicorn). `container_build_config` est fusionné avec les propres paramètres de build de la configuration de Saleor (le Dockerfile dans `Saleor_Common/scripts`) ; laissez-le à `{ enabled = true }`. Conservez `container_image_source = "custom"` : l'image stock `ghcr.io/saleor/saleor` ne contient aucun des points d'entrée de ce module, elle n'aurait donc ni `DATABASE_URL` ni de worker.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }   # headroom for uvicorn + Celery
min_instance_count  = 1         # keep the Celery worker and beat scheduler running
timeout_seconds     = 600       # long imports and bulk GraphQL mutations
service_labels      = { tier = "commerce" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre libellé et
votre annotation. Attendez ensuite 20 minutes sans trafic et vérifiez que le worker est toujours actif :

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health/"      # no cold start
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 \
  | grep -i -E "celery|beat|Scheduler"
```

Ce que les logs de Celery affichent pendant l'inactivité dépend de ce qui est planifié et de Redis (Lab 21) ; cela n'a pas
été mesuré sur ce module.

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
  chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une
  entrée de type REVISION sans `revision`, font échouer le plan. Les deux révisions exécutent leur propre worker Celery
  tant qu'elles ont toutes deux des instances, maintenez donc le déploiement canary court.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- Avec `cpu_always_allocated = true`, le composant jumeau Dashboard a également besoin d'au moins 1 vCPU / 512 Mio
  — Cloud Run rejette les tailles inférieures avec le mode processeur toujours alloué. Le module le dimensionne déjà en conséquence.
- Ne définissez pas `cpu_always_allocated = false` pendant que le worker s'exécute : le processeur est alors bridé entre
  les requêtes et le travail en file d'attente est bloqué.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible ; revenir à 0 supprime le test de disponibilité.

#### Rétablir {#revert-2}

```hcl
container_resources = { cpu_limit = "2000m", memory_limit = "3Gi" }
min_instance_count  = 0
timeout_seconds     = 300
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et arrête la facturation continue (always-on).

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de l'API Saleor, exiger une
> connexion Google en amont et comprendre l'impact de ces deux mesures sur le Dashboard et les vitrines e-commerce.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé au dernier choix lorsque Cloud Armor/CDN est activé (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application Saleor. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge (load balancer) requis. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. Recommandé pour les déploiements internes ou réservés aux administrateurs. |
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

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/health/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Le Dashboard est un service séparé qui conserve sa propre entrée publique, et son code s'exécute dans votre
navigateur — par conséquent, si l'API est interne, le Dashboard se charge toujours mais ne peut pas joindre l'API,
et aucune vitrine non plus. Définissez à nouveau `ingress_settings = "all"` et confirmez que `/health/` renvoie
200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à l'API. Le
  Dashboard est un service distinct dont le code JavaScript appelle l'API en cross-origin ; le fait que ces
  appels transportent une session IAP **n'a pas été mesuré** sur ce module — attendez-vous à ce que le Dashboard et chaque
  vitrine nécessitent leur propre chemin d'accès. IAP convient à une API utilisée uniquement par du personnel authentifié.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Règles de protection, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant qu'aucun changement ne soit effectué. C'est voulu : activer IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Saleor inatteignable par
  quiconque.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Saleor (webhooks, passerelles de paiement, SMTP)
  via Cloud NAT. Vérifiez que le service renvoie toujours des codes 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; la propre page 404 de Saleor = mauvais chemin.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une authentification en amont de l'API ; Saleor nécessite toujours son propre token en aval.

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
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour les configurations Saleor non sensibles telles que les indicateurs de fonctionnalités (feature flags), les niveaux de journalisation ou les points de terminaison d'API. Pour les valeurs sensibles, utilisez plutôt secret_environment_variables. (par ex., &#123; APP_COLOR = "blue", LOG_LEVEL = "debug" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution ; le texte clair n'est jamais stocké dans l'état Terraform. (par ex., &#123; API_KEY = "prod-api-key", DB_PASSWORD = "saleor-db-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes, après la création ou la mise à jour d'un secret, avant de procéder aux opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. Augmentez cette valeur si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0 à 300. (par ex., 30) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation limitant l'emplacement) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Définissez ensuite :

```hcl
environment_variables = {
  DEFAULT_COUNTRY = "GB"                # a real Saleor setting: the shop's default country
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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Plain vs secret-backed variables on the live revision
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "DEFAULT_COUNTRY|LAB_PASSWORD|API_KEY"
# expect DEFAULT_COUNTRY with a plain value; LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

Saleor ignore `LAB_PASSWORD` et `API_KEY` ; ils illustrent seulement le mécanisme. Les paramètres Saleor réels se placent dans les mêmes maps — `DEFAULT_COUNTRY`, `DEFAULT_CURRENCY`, `EMAIL_URL` (`smtp://user:password@host:port` ; à placer dans `secret_environment_variables`), `ALLOWED_CLIENT_HOSTS`. Votre map est fusionnée après la configuration `ALLOWED_HOSTS = *` de Saleor, vous pouvez donc également surcharger celle-ci ; la base de données, le bucket de médias et les variables du superutilisateur sont définis par le socle (foundation) et le wrapper après les vôtres.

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

> **Objectif :** planifier les sauvegardes de base de données, en lancer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage Cloud Storage) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données et de NFS s'exécute. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Exécute `$SERVICE-backup-import` pendant l'apply pour restaurer `backup_file`. Avec `database_type = "NONE"`, il exécute `$SERVICE-files-import` à la place, ce qui restaure les fichiers d'un site disposant d'un dossier sur le disque partagé ou d'un bucket propre, et est rejeté lors du plan lorsque le site ne possède ni l'un ni l'autre. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'import. Utilisez 'gcs' pour importer depuis le bucket de sauvegardes créé automatiquement, ou 'gdrive' pour importer depuis un identifiant de fichier Google Drive. GCS est recommandé en production pour de meilleures sécurité et performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension du fichier. Pour les sources GCS, tous les formats sont pris en charge. Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true. (ex. 'sql', 'gz', 'tar') |

**Quel fichier une restauration lit.** L'import lit `backup_file`, un nom de fichier simple situé dans le bucket de sauvegardes du module (valeur par défaut `backup.sql`), de sorte que `enable_backup_import = true` restaure `gs://gcs-$SERVICE-backups/<backup_file>`. Rien ne prépare ce fichier pour Saleor ; téléchargez d'abord votre dump sous ce nom (voir *Pour aller plus loin*). La sauvegarde couvre la base de données et les buckets du module (`backup_include_buckets`, activés par défaut), de sorte que les images produits du bucket `media` (Lab 11) sont copiées dans `files/` du bucket de sauvegardes. Un dump seul ne les contient pas.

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
- **Restauration via le module (non exécutée sur ce module).** Uploadez un dump PostgreSQL en tant que `gs://gcs-$SERVICE-backups/backup.sql`, puis définissez `enable_backup_import = true` (avec `backup_source = "gcs"`, `backup_format = "sql"`) et faites un apply, puis rétablissez-le à `false`. Une restauration ne s'effectue que dans une base de données sans tables, utilisez-la donc sur un nouveau site.
- La sauvegarde nocturne copie déjà le bucket de médias. Pour effectuer votre propre copie à un moment choisi : `gcloud storage cp -r "gs://gcs-$SERVICE-media/*" "gs://<your-backup-bucket>/media-$(date +%F)/"`.

#### Points de vigilance {#watch-out-for-5}

- Un dump restauré dans un autre déploiement emporte le catalogue et les commandes, mais les tokens signés avec l'ancienne `RSA_PRIVATE_KEY` du déploiement n'y sont pas valides ; le personnel doit se reconnecter et les tokens d'application doivent être réémis. Les images de produits doivent également se trouver dans le nouveau bucket `media` du déploiement : le site les dessert depuis cet emplacement, à sa propre adresse sous `/media/`.
- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- Activer `enable_backup_import` sans avoir préalablement importé `backup.sql` génère un job d'import sans fichier à lire.

#### Rétablir {#revert-5}

```hcl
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
enable_binary_authorization = true   # evaluation mode stays ALWAYS_ALLOW: not exposed on this module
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
# Binary Authorization is set on the service (and on the Dashboard sibling)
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

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données Saleor dans le cadre d'un déploiement.

**Ce que vous allez faire :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le bucket `gcs-$SERVICE-data` inutilisé de la ligne de base ; n'importe quel bucket du projet convient.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le job `$SERVICE-custom-sql`, lançant chaque `.sql` situé sous le chemin dans l'ordre lexicographique. Nécessite un bucket, un chemin et une base de données (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Oui | `true` s'exécute en tant qu'utilisateur root de l'instance au lieu de l'utilisateur de l'application. |
| `nfs_instance_name` | `""` | **Non** | Cible une VM NFS spécifique au lieu de l'auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** font également partie de ce groupe. Ils choisissent le serveur NFS monté sur `nfs_mount_path` : une VM existante par son nom, ou le nom de base pour celle que ce déploiement crée lorsqu'aucune n'est trouvée. Saleor n'écrit rien sur le partage, mais sa VM héberge également le Redis du tenant (Lab 21). Laissez ces deux paramètres sur leurs valeurs par défaut sur un socle `Services_GCP`, qui fournit le serveur.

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
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- N'écrivez jamais directement dans les tables de Saleor de cette manière ; son schéma relève des migrations de Django, et une modification manuelle peut casser le `db-migrate` suivant.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---


---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer l'API Saleor derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré — et observer l'impact sur le Dashboard.

**Ce que vous allez faire :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule l'ingress) · accéder à l'API sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat représente la majeure partie) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité de pare-feu d'application web (WAF) Cloud Armor frontée par un équilibreur de charge HTTPS global. Offre une protection contre les menaces du Top 10 de l'OWASP, une atténuation des attaques DDoS et des contrôles de liste blanche/noire d'IP. Une fois activé, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR d'IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour mettre en liste blanche les plages d'IP du bureau ou du VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor est à true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global pour mettre en cache les ressources statiques et les réponses API sur les emplacements de périphérie de Google. Réduit la latence pour les utilisateurs finaux et déleste le service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Sert de filet de sécurité — les images au-delà de ce nombre peuvent être supprimées par d'autres règles de nettoyage mais ne sont pas supprimées indépendamment. S'applique uniquement au référentiel créé de manière intégrée (inline) et est limité aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Lorsque défini sur true, supprime automatiquement les images de conteneur non étiquetées (couches orphelines et artefacts de build intermédiaires) du référentiel Artifact Registry créé de manière intégrée. N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. (ex. : true)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée. Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées du référentiel Artifact Registry créé de manière intégrée. Les images comprises dans le décompte max_images_to_retain sont toujours conservées quel que soit leur âge. N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée. Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 (valeur de Services_GCP). |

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

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Saleor through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `api.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["api.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/health/" | grep -i location`.
- Vérifiez les en-têtes du CDN avec `curl -sI "https://$LB_HOST/health/" | grep -i -E "age|cache"` lors de requêtes répétées. L'API de Saleor est une API GraphQL dynamique sur `POST`, que le CDN ne met pas en cache ; le CDN apporte donc peu ici.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- **Le Dashboard perd l'accès à l'API.** Le `API_URL` du Dashboard est précompilé à partir de l'adresse `run.app` de l'API, que ce lab ferme. Après l'apply, le Dashboard se charge toujours (il s'agit d'un service distinct doté de sa propre entrée) mais ses appels vers l'API échouent, de sorte que personne ne peut s'y connecter. Le module ne propose aucun paramètre pour pointer le Dashboard vers le nom d'hôte de l'équilibreur de charge. *Déduit du code, non mesuré.* Les vitrines (storefronts) doivent également basculer vers le nom d'hôte de l'équilibreur de charge.
- Le `ALLOWED_HOSTS = *` de Saleor accepte le nouveau nom d'hôte sans configuration supplémentaire.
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

> **Objectif :** découvrir où Saleor stocke réellement les médias de produits, prouver qu'ils persistent après une nouvelle révision, et ajouter votre propre bucket ainsi qu'un montage GCS Fuse.

**Vous allez :** importer une image de produit et la retrouver dans le bucket `media` · forcer une nouvelle révision et la relire · ajouter un bucket et un point de montage GCS Fuse · découvrir quels paramètres de stockage Saleor ignore.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les options CMEK créent un trousseau de clés et des clés KMS ; elles n'ont pas été testées sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets nommés `gcs-$SERVICE-<name_suffix>` : `location`, `storage_class`, `force_destroy` (true), `versioning_enabled`, `lifecycle_rules`, `public_access_prevention` (enforced), `uniform_bucket_level_access` (true), `cors`. **La suppression d'une entrée détruit ce bucket.** |
| `enable_nfs` | `true` | **No** | Fournit un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. À utiliser pour le stockage des fichiers médias de Saleor, tels que les documents importés et les ressources utilisateur. Lorsqu'il est activé, configurez le chemin de montage du conteneur à l'aide de nfs_mount_path. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Saleor lira et écrira les fichiers partagés dans ce chemin. Utilisé uniquement lorsque enable_nfs est à true. (ex. : '/mnt/nfs', '/mnt', '/data') |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur via GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage du conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "media", bucket_name = "my-media-bucket", mount_path = "/app/media", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés CMEK du projet / `storage-key` s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS pour Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où elle modifie l'état KMS du projet. |

**Où Saleor conserve ses fichiers.** Le wrapper définit `GS_MEDIA_BUCKET_NAME = gcs-<SERVICE>-media`, de sorte que Saleor stocke les images de produits et autres médias dans ce bucket **via l'API Cloud Storage**, sans montage de système de fichiers. Ce bucket provient de la configuration de Saleor, et non de `storage_buckets`, par conséquent la modification de cette liste ne l'affecte jamais. L'entrée par défaut `storage_buckets`, `data` et le partage NFS situé à `/mnt/nfs` ne sont pas utilisés par Saleor. Conservez `enable_nfs = true` pour la Redis du tenant sur la VM NFS (Lab 21), sauf si vous définissez votre propre `redis_host` ; la description de la variable (« Use for Saleor media file storage ») est obsolète.

**Comment les visiteurs récupèrent les fichiers.** Le bucket `media` est privé. Saleor distribue des adresses de la forme `https://<your-site>/media/…`, et le site lit le fichier depuis le bucket et l'envoie.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "assets", versioning_enabled = true },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "assets"
  { name = "assets", bucket_name = "", mount_path = "/mnt/gcs-assets", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-assets` avec le versionnement et déploie une nouvelle révision dotée du volume supplémentaire.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-assets at /mnt/gcs-assets, the NFS volume at /mnt/nfs, and /cloudsql
```

**Écriture-redémarrage-lecture sur les médias de produits.** Dans le tableau de bord, ouvrez **Products**, ouvrez (ou créez) un produit et importez une image. Recherchez-la ensuite dans le bucket, forcez une nouvelle révision et relisez-la :

```bash
gcloud storage ls -r "gs://gcs-$SERVICE-media/" | tail -5        # the uploaded image (and its thumbnails)
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Rechargez le produit dans le tableau de bord : l'image doit toujours s'afficher. Elle réside dans le bucket, et non dans le conteneur, ce qui lui permet de survivre aux révisions et au scaling à zéro. (L'étape **Update** suivante supprime à nouveau la variable `LAB_RESTART`, ce qui est sans conséquence.) Un test antérieur a validé le chemin d'écriture du bucket à l'aide d'un fichier de test écrit par un job sur la même image ; un import via le tableau de bord n'avait pas été enregistré.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket ainsi que son contenu (`force_destroy` est défini sur true par défaut). Le bucket `media` ne figure pas dans cette liste et n'est pas affecté.
- Ne définissez pas vous-même `GS_MEDIA_BUCKET_NAME` et ne la supprimez pas : sans elle, Saleor revient au disque propre du conteneur, et chaque image est perdue lors de la prochaine instance.
- Le bucket `media` conserve la prévention d'accès public `inherited`, mais le bucket à accès uniforme de Saleor rejette les ACL par objet ; par conséquent, ne définissez pas `GS_DEFAULT_ACL`.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-assets` et retire le point de montage.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de Saleor et ses extensions, identifier les paramètres qui nomment réellement la base de données, et faire pivoter son mot de passe automatiquement sans perturber Saleor.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à partir de la révision · confirmer les extensions PostgreSQL · identifier les paramètres inactifs · activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Utilisez 'POSTGRES' ou 'MYSQL' pour déployer la dernière version prise en charge, une version spécifique telle que 'POSTGRES_15' ou 'MYSQL_8_0' pour des déploiements épinglés à une version, ou 'NONE' pour ignorer entièrement le provisionnement de la base de données. |
| `application_database_name` | `"saleor_db"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application Saleor en tant que variable d'environnement DB_NAME. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des underscores. (ex. : 'saleor_db', 'app_prod') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles (Foundations) dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), si bien que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservée pour des raisons de compatibilité et INACTIVE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"saleor_user"` | Yes | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application Saleor. Injecté dans l'application en tant que variable d'environnement DB_USER. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des underscores. (ex. : 'saleor_user', 'app_svc') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles (Foundations) dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), si bien que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INACTIF : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). La modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir la section *Points de vigilance*. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour prendre en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte. (ex. : 90) |
| `initialization_jobs` | `[]` | Yes | Liste des jobs Cloud Run exécutés une fois pendant ou après le déploiement pour initialiser l'application. Les cas d'usage courants incluent les migrations de base de données Saleor (manage.py migrate), la collecte de fichiers statiques et le chargement de données initiales (seed). Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "db-migrate", image = "my-saleor-image:latest", command = ["python", "manage.py", "migrate"], execute_on_apply = true }]. |

**Ce qui s'applique ici.**

- `application_database_name` (`saleor_db`) et `application_database_user` (`saleor_user`) ne nomment rien : le socle crée la base de données et l'utilisateur avec des noms dérivés du nom de service (`$SERVICE`, les tirets devenant des underscores) et les injecte en tant que `DB_NAME` et `DB_USER`, à partir desquels le point d'entrée de Saleor construit `DATABASE_URL`.
- Les extensions PostgreSQL `pg_trgm`, `unaccent`, `hstore` et `citext` proviennent de la configuration
  de Saleor et sont installées par le job `db-extensions` du module socle ; il n'y a pas de champ de formulaire
  pour elles sur ce module.
- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** des deux jobs de Saleor, `db-init` et
  `db-migrate`. Un job portant le même nom **remplace** le job intégré, il doit donc accomplir le même travail ;
  dans le cas contraire, un nouveau déploiement n'aura ni rôle de base de données ni schéma.
- `database_type` doit rester `POSTGRES_15` ; Saleor fonctionne exclusivement sur PostgreSQL.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, un service répartiteur, un déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module. Le job `db-extensions` est vérifié sur `Wikijs_CloudRun` (exécuté le 18/11/2026, valeur représentative).

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD"

# The extensions job ran
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-extensions\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -i -E "pg_trgm|unaccent|hstore|citext"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` et `DB_USER` soient égaux au
nom du service avec des underscores, à ce que `DB_PASSWORD` soit une référence de secret, et à retrouver les quatre extensions dans les
logs du job.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne indiquant la fin de la rotation, à une nouvelle version `ENABLED` et à la conservation de la précédente `DISABLED` (gardée
pour le retour arrière). Les instances lisent le mot de passe au démarrage — le point d'entrée le place dans
`DATABASE_URL` une seule fois —, forcez donc une nouvelle instance (effectuez un **Update** avec une modification inoffensive telle que
`environment_variables = { ROTATION_CHECK = "1" }`), puis répétez la requête GraphQL de la tâche 2,
qui lit la base de données.

#### Pour aller plus loin {#explore-further-10}

- Définissez `application_database_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît
  (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste
  inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt les connexions si la modification est effectuée sur un déploiement en cours d'exécution.** Cette action écrit un nouveau
  mot de passe dans Secret Manager alors que la base de données contient toujours l'ancien. Pour rétablir la situation, réexécutez le
  job de base de données idempotent :
  `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`.
  Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- Conservez `enable_cloudsql_volume = true` (Lab 4) : le DSN de socket du point d'entrée en a besoin. Sur l'IP
  privée, cela générerait une URL TCP standard sans `sslmode`, ce qu'un serveur exigeant TLS
  rejette. *Non mesuré ici.*

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter un job planifié aux côtés de Saleor, et comprendre le service complémentaire (sibling) que ce module ajoute lui-même.

**Vous allez :** ajouter un job déclenché par Cloud Scheduler qui vérifie l'API · l'exécuter à la demande · voir comment
le service complémentaire Dashboard est câblé.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `cron_jobs` | `[]` | Yes | Liste des tâches récurrentes planifiées déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, la planification au format cron, les limites de ressources et les montages de volumes NFS ou GCS optionnels. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "clearsessions", schedule = "0 3 * * 0", image = "my-saleor-image:latest", command = ["python", "manage.py", "clearsessions"] }]. |

**Le service complémentaire Dashboard.** Ce module déploie son propre service complémentaire, `$SERVICE-dashboard`, et
injecte son URL dans l'API en tant que `SALEOR_DASHBOARD_URL`. Les paramètres `additional_services` et
`additional_containers` sont des variables de câblage de plateforme sur ce module et sont ignorés ;
vous ne pouvez donc pas ajouter de service complémentaire (sibling) ou de sidecar ici. Contrairement à un service complémentaire classique, le Dashboard dispose d'un trafic entrant **public** (public ingress),
car les navigateurs de ses utilisateurs le chargent directement.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
cron_jobs = [{
  name = "api-ping", schedule = "17 * * * *", image = "curlimages/curl:8.11.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/health/ && echo saleor-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-api-ping` et son déclencheur Scheduler. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module. *Le chemin `additional_services` fourni par le module (ici, le Dashboard de Saleor) a été vérifié sur N8N_AI (exécuté le 18/11/2026, valeur représentative).*

```bash
# The Dashboard sibling: public ingress, API_URL pointing at the API
gcloud run services describe "$DASHBOARD" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "run.googleapis.com/ingress:|API_URL" -A1
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 SALEOR_DASHBOARD_URL

# The scheduled job
gcloud scheduler jobs describe "$SERVICE-api-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-api-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-api-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # saleor-ok
```

Résultat attendu : le trafic entrant (ingress) du Dashboard est `all` et son `API_URL` se termine par `/graphql/` ; le planificateur
est `ENABLED` avec votre expression cron ; et l'exécution manuelle consigne `saleor-ok`. Un appel à l'API démarre également une
instance si celle-ci était redescendue à zéro, ce qui réveille le worker Celery co-localisé (Lab 4).

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.

#### Points de vigilance {#watch-out-for-11}

- Les propres tâches périodiques de Saleor s'exécutent dans le planificateur Celery beat à l'intérieur du conteneur de l'API, et non en tant que
  jobs Cloud Run ; ce groupe ajoute vos propres jobs à côté d'elles.
- Dans les chaînes HCL, `%{` initie une directive de modèle — échappez-la sous la forme `%%{`.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
cron_jobs = []
```

Le job et son déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de Saleor et leur délai de grâce au démarrage, configurer un test de disponibilité (uptime check) qui vous alerte par page, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter les sondes en direct · créer un test de disponibilité sur `/health/` · ajouter une alerte sur
le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir ci-dessous) ·
**Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et `support_users`
(Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | see `variables.tf` | Yes | Configuration de la sonde de démarrage (startup probe) de Cloud Run, qui détermine quand le conteneur Saleor est prêt à recevoir du trafic après son démarrage. Cloud Run ne dirige pas de requêtes vers l'instance tant que cette sonde n'a pas réussi. Utilise l'endpoint '/healthz' par défaut. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration de la sonde de vivacité (liveness probe) de Cloud Run, qui vérifie périodiquement si le conteneur Saleor en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Utilise l'endpoint '/healthz' par défaut. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration d'un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application Saleor depuis plusieurs emplacements mondiaux. Déclenche une alerte si le point de terminaison devient inaccessible. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de liveness Cloud Run, qui vérifie périodiquement si le conteneur en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run, qui détermine quand le conteneur est prêt à recevoir du trafic après son démarrage. Cloud Run ne routera pas de requêtes vers l'instance tant que cette sonde n'aura pas réussi. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent la révision par le
biais de la configuration Saleor ; `startup_probe_config` et `health_check_config` ne sont pas utilisés. Les deux
valeurs par défaut sont HTTP sur `/health/` (avec la barre oblique finale) :

- `startup_probe` : délai initial de 60 s, délai d'expiration (timeout) de 5 s, toutes les 10 s, 30 échecs — environ six minutes.
  Le commentaire de la variable elle-même en explique la raison : avec 3 échecs, la sonde abandonnait alors que le conteneur
  était encore en train de démarrer lors du premier lancement, et l'apply échouait.
- `liveness_probe` : délai initial de 30 s, délai d'expiration (timeout) de 5 s, toutes les 30 s, 3 échecs.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/health/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "saleor-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (quand `support_users` est défini) et votre politique d'alerte.
Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|failureThreshold|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : les deux sondes sur `/health/` avec les minutages ci-dessus ; un test de disponibilité
`$SERVICE-uptime-check` sur `/health/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si
le Lab 10 est appliqué) ; une règle `$SERVICE-saleor-request-volume`. Dans la Console, **Monitoring →
Uptime checks** montre le test comme réussi depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Conservez la barre oblique finale : `/health/` est le chemin de Saleor, et la redirection de Django depuis `/health` n'est
  pas un 200.
- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- Ne raccourcissez pas la sonde de démarrage (startup) : un premier démarrage, ou le premier démarrage après un changement de version, est
  lent.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** trouver le serveur Redis qui héberge le cache de Saleor et la queue Celery, identifier quelles bases de données de celui-ci appartiennent à ce site, et apprendre quand utiliser votre propre serveur Redis.

**Vous allez :** lire les paramètres Redis reçus par la révision · confirmer dans les journaux (logs) quelles bases de données Saleor
utilise et que le worker Celery se connecte · voir ce qui se passe sans Redis.
**Temps :** 20 min · **Coût :** aucun (la VM NFS partagée héberge également Redis) · **Prérequis / configuration
externe :** `enable_nfs = true` (par défaut) ou votre propre `redis_host`.

> **Plusieurs applications partagent le serveur Redis du tenant, chacune dans ses propres bases de données.** La plateforme attribue à chaque
> site son propre bloc de bases de données dédiées. Saleor utilise la première pour son cache et la suivante pour sa queue Celery, de sorte que deux déploiements Saleor au sein d'un même tenant ne partagent pas la même queue.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Active Redis comme backend de stockage des sessions et de mise en cache pour Saleor. Lorsque cette option est activée (true), configurez redis_host et redis_port pour pointer vers votre instance Redis. Recommandé pour les déploiements de production nécessitant des sessions persistantes ou la prise en charge du framework de cache de Saleor. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis utilisé par Saleor pour le stockage des sessions et le cache. Requis lorsque enable_redis est à true. Remplacez-le par un hôte Redis externe tel qu'une instance Memorystore (par ex., '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `6379` | Yes | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. Saleor l'utilise pour se connecter lors des opérations de session et de cache (par ex., 6379). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce que fait ce groupe sur Saleor.** Avec `enable_redis = true` (la valeur par défaut), le socle injecte
`REDIS_HOST` — l'IP du serveur NFS lorsque `redis_host` est vide — et `REDIS_PORT`, ainsi que pour le
Redis du tenant également `RAD_REDIS_DATABASE` (la première base de données de ce site), le mot de passe si ce Redis en possède un,
et l'adresse complète `REDIS_URL`. Saleor ne les lit pas directement : le point d'entrée (entrypoint) les convertit en
`CACHE_URL` et `CELERY_BROKER_URL` à chaque démarrage et enregistre dans les journaux (logs) les bases de données qu'il utilise. Pour un serveur
personnel, définissez `redis_host`, et `redis_auth` s'il nécessite un mot de passe ; le point d'entrée intègre le mot de passe
dans les deux adresses. Sans Redis, le worker n'a pas de queue : les e-mails, les webhooks et autres tâches de fond
ne s'exécutent pas, et le journal de démarrage l'indique. Laissez cette option activée.

#### Étape 1 — Configurer {#step-1--configure-13}

Ce sont les valeurs par défaut, il n'y a donc rien à modifier :

```hcl
enable_redis = true
redis_host   = ""        # empty: the NFS VM's Redis (needs enable_nfs = true)
redis_port   = 6379
```

#### Étape 2 — Appliquer {#step-2--apply-13}

Rien à appliquer sur un site utilisant les valeurs par défaut. Sur un site où Redis était désactivé, **Update** lance une nouvelle
révision avec les variables Redis (~3 minutes).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS_HOST|REDIS_PORT|RAD_REDIS_DATABASE|NFS_SERVER_IP"
# REDIS_HOST equals NFS_SERVER_IP
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 \
  | grep -i -E "Redis: |no Redis|Connected to redis|celery@.*ready|Cannot connect"
# Redis: … cache in database <n>, … queue in database <n+1>
```

`CACHE_URL` et `CELERY_BROKER_URL` sont construits à l'intérieur du conteneur au démarrage, ils n'apparaissent donc pas
dans la description du service ; les lignes de journaux (logs) constituent la preuve.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true` avec `redis_host = ""` et `enable_nfs = false` dans un projet sans
  aucun serveur NFS détectable : le plan échoue — l'hôte Redis par défaut **est** le serveur NFS.
- Pointez `redis_host` vers votre propre instance Memorystore pour attribuer à ce Saleor un serveur Redis dédié.

#### Points de vigilance {#watch-out-for-13}

- Changer de serveur Redis fait basculer Saleor vers une queue vide : les tâches qui attendaient sur l'ancien serveur ne
  sont pas transférées. Effectuez cette opération pendant une période creuse.
- `enable_redis = false` laisse Saleor sans queue (voir ci-dessus). Le plan ne s'y oppose pas.
- Les clés sur le serveur Redis partagé survit à une suppression (destroy) (la VM NFS conserve un instantané RDB).

#### Rétablir {#revert-13}

```hcl
enable_redis = true
redis_host   = ""
redis_port   = 6379
redis_auth   = ""
```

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

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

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

7. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée disposant généralement uniquement d'une IP privée, utilisez **Cloud SQL Studio** dans la console (base de données et utilisateur = `$SERVICE` avec les tirets remplacés par des underscores, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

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
- **200 mais l'application est cassée :** `/health/` répond sans prouver que la base de données fonctionne — exécutez la requête GraphQL de la Tâche 2, qui effectue une lecture.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni votre propre entrée `initialization_jobs` nommée `db-init`, elle a remplacé celle intégrée.
- **Le tableau de bord se charge mais la connexion est impossible :** son `API_URL` intégré (l'adresse `run.app` de l'API) n'est plus joignable — après l'ingress interne du Lab 5, l'équilibreur de charge du Lab 10 ou l'IAP (le Lab 13 montre comment le lire).
- **Celery ne parvient pas à se connecter à Redis, ou les e-mails et webhooks ne partent jamais :** Redis est éteint (le journal de démarrage indique `no Redis`), ou `redis_host` pointe vers un serveur qui requiert un mot de passe et `redis_auth` est vide (Lab 21).
- **Échec du test de disponibilité (uptime check) sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/health/` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance (scale to zero).
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gard-fous se déclenchent avant qu'aucun changement ne soit effectué (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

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

### Notes spécifiques à Saleor pour les tâches 3 à 6 {#saleor-specific-notes-for-tasks-36}

- **Mise à niveau de Saleor.** Épinglez `application_version` à un tag publié à la fois pour l'API et le Dashboard (Lab 3). Le job `db-migrate` met à jour le schéma avant le démarrage de la nouvelle révision. Effectuez d'abord une sauvegarde (Lab 7) : une migration ne peut pas être annulée par un retour arrière (rollback) de la révision.
- **Conservez une seule instance et gardez Redis activé.** Chaque instance exécute son propre worker Celery avec le planificateur (beat scheduler), donc `max_instance_count` supérieur à 1 duplique les tâches périodiques (Lab 4) ; sans Redis, le worker n'a pas de file d'attente (Lab 21) ; et à `min_instance_count = 0`, le worker s'arrête lorsque le service passe à zéro instance.
- **Les secrets Saleor ne sont pas faits pour la rotation.** `SECRET_KEY` et `RSA_PRIVATE_KEY` signent les sessions et les jetons ; les remplacer déconnecte tout le monde (tâche 2, étape 4). Changez le mot de passe administrateur dans le Dashboard plutôt que dans Secret Manager : le secret n'est utilisé que lors de la création du superutilisateur.
- **La révision ne devient jamais prête.** Lisez d'abord les journaux de la révision. Le point d'entrée affiche l'utilisateur et l'étape du superutilisateur avant de démarrer Celery et uvicorn. Une erreur de base de données pointe vers la socket ou le mot de passe (relancez `$SERVICE-db-init`, Lab 12) ; une interruption pour dépassement mémoire signifie que le conteneur dispose de moins de 3 Gio (Lab 4) ; un échec de sonde de démarrage (startup probe) lors d'un premier démarrage signifie généralement que le budget de temps a été réduit (Lab 14).
- **Les images de produits disparaissent après une nouvelle révision.** Vérifiez `GS_MEDIA_BUCKET_NAME` sur la révision (Lab 11) ; sans cela, Saleor écrit sur le disque propre du conteneur.
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données Saleor ainsi que le bucket `media` contenant toutes les images de produits (`force_destroy`). Effectuez d'abord un export et copiez le bucket (Lab 7).

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf en cas de personnalisation du module. (ex. : "Saleor : Déployer une application Saleor prête pour la production sur Google Cloud Run avec Cloud SQL, le stockage média GCS et l'intégration Secret Manager.") |
| `module_documentation` | voir `variables.tf` | **No** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. (ex. : 'https://docs.radmodules.dev/docs/modules/Saleor_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement (par ex. ["Cloud Run", "Cloud SQL", "Artifact Registry"]). |
| `credit_cost` | `175` | **No** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (ex. : 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions qui desservent activement du trafic ne sont jamais supprimées. Définissez sur 0 pour désactiver le nettoyage (par ex. 7). Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur vrai (true) et que Services_GCP n'a pas préconfiguré la politique. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_services` | `[]` | Yes | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application Saleor principale. À utiliser pour provisionner des services secondaires ou d'assistance tels que Redis, des workers Celery ou des processeurs d'arrière-plan. Chaque service est déployé en tant que service Cloud Run indépendant au sein du même projet et de la même région. L'URL du service peut être injectée dans l'application principale via output_env_var_name. Exemple : [&#123; name = "redis", image = "redis:alpine", port = 6379, min_instance_count = 0, max_instance_count = 1 }]. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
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
| Lab 2 — Environnement de déploiement et isolation | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez Saleor avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Épinglez la version de Saleor (API **et** Dashboard), découvrez quels champs d'identité sont actifs et tracez la nouvelle image et révision |
| Lab 4 — Exécution et mise à l'échelle (scaling) | Dimensionnez le conteneur de l'API, maintenez actifs le worker Celery et le planificateur de Saleor, éliminez les démarrages à froid et répartissez le trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôlez qui peut accéder à l'URL `run.app` de l'API, ajoutez une authentification Google en amont et observez l'impact sur le Dashboard |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Organisez des scripts SQL ordonnés dans un bucket et demandez au module de les exécuter sur la base de données Saleor |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placez un équilibreur de charge HTTPS global, un WAF et un CDN devant l'API Saleor sur un domaine nip.io ou personnalisé — et comprenez pourquoi le Dashboard perd alors la connexion à l'API |
| Lab 11 — Cloud Storage et NFS | Trouvez où Saleor stocke réellement les médias des produits, vérifiez qu'ils persistent après une nouvelle révision, et ajoutez votre propre bucket et point de montage GCS Fuse |
| Lab 12 — Backend de base de données | Trouvez l'identité et les extensions de la base de données de Saleor, identifiez les paramètres inactifs et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs Cron, services supplémentaires et sidecars | Ajoutez un job Cloud Run planifié et découvrez comment le service connexe (sibling) du Dashboard ajouté par ce module est configuré |
| Lab 14 — Observabilité et santé | Lisez les sondes `/health/` de Saleor et leur long budget de démarrage, créez un test de disponibilité et une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Trouvez le Redis qui héberge le cache de Saleor et sa file d'attente Celery, identifiez les bases de données qui y sont associées sur ce site, et apprenez quand utiliser votre propre instance |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
