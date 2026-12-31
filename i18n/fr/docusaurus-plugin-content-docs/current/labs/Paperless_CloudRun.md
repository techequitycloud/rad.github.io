---
title: "Paperless-ngx sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Paperless-ngx sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Paperless_CloudRun.md @ ce7fdd13 sha256:661cf30ff503 -->

# Paperless sur Cloud Run — Guide de lab {#paperless-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Paperless_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 50 minutes, la majeure partie étant consacrée à l'attente du premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Paperless-ngx est un système de gestion de documents open source : il prend en charge des documents numérisés ou importés, exécute une reconnaissance optique de caractères (OCR) sur ceux-ci (Tesseract) et les rend recherchables et étiquetables via une interface utilisateur Web et une API REST. Le module **Paperless on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) à l'écoute sur le port 8000, adossé à Cloud SQL pour PostgreSQL 15. Il s'agit d'une fine surcouche. Les éléments spécifiques à Paperless proviennent de la configuration partagée de l'application Paperless : une image personnalisée construite `FROM ghcr.io/paperless-ngx/paperless-ngx` dont le script de démarrage associe les variables de la plateforme `DB_*` aux propres noms `PAPERLESS_DB*` de Paperless, puis passe le relais au superviseur de processus de l'image (`/init`, s6-overlay), qui démarre le serveur Web et les workers d'arrière-plan de Paperless (le worker de tâches Celery, le planificateur et le consommateur de documents) dans le même conteneur ; le job `db-init` qui crée le rôle et la base de données ; ainsi que deux secrets générés, le secret `PAPERLESS_SECRET_KEY` de Paperless et le mot de passe du premier administrateur. Les documents stockés vont dans un bucket Cloud Storage, `media`, monté avec GCS Fuse sur `/usr/src/paperless/media`, le dossier racine des médias de Paperless. Le broker de Celery est le serveur Redis situé sur la machine virtuelle NFS partagée. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

La configuration de base maintient une instance active, avec un processeur toujours alloué, et est facturée en continu. Les workers d'arrière-plan s'exécutent au sein de cette instance, de sorte que l'OCR et l'indexation d'un nouveau document se poursuivent lorsque personne n'utilise le site. Vous pouvez également laisser le site se mettre en veille, ce qui coûte moins cher mais fait que ce travail doit attendre la prochaine visite ; le Lab 4 illustre ce compromis.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités documentaires de Paperless. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une configuration de base, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Tronc commun (Tâches 1 et 2).** Déployez une configuration de base avec les valeurs par défaut et vérifiez-la, y compris la première connexion en tant qu'utilisateur administrateur généré. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le tronc commun, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes : configurer → apply → vérifier → explorer → revenir en arrière.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Paperless avec les valeurs par défaut, vous connecter en tant qu'administrateur généré et identifier chaque ressource créée | 30–40 min | Base | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Paperless sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, et voir ce que `application_version` modifie ou non dans ce module | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, comprendre pourquoi une instance reste active pour les workers d'arrière-plan de Paperless, mesurer le coût de la mise en veille et répartir le trafic entre révisions | 30–40 min | Oui (plus de mémoire ; l'instance toujours active est comprise dans la base) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google en amont de Paperless | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et ajouter des libellés et des annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40 min ou plus (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN en amont de Paperless, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un point de montage GCS Fuse sans perdre le montage des médias, et prouver qu'un document stocké survit à une nouvelle révision | 25 min | Minime | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Paperless, identifier les paramètres qui les nomment réellement et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucune |
| [Lab 13](#lab-13--initialization-jobs--health-checks-group-13) | 13 | Étendre la chaîne de jobs d'initialisation sans perdre `db-init`, et voir ce que `additional_services` peut ajouter (Tika, Gotenberg) | 20–25 min | Minime | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Paperless, créer un test de disponibilité (uptime check) sur un chemin renvoyant 200 et ajouter une politique d'alerte personnalisée | 20 min | Minime | Aucune |
| [Lab 15](#lab-15--module-settings-group-15) | 15 | Définir le fuseau horaire et la langue OCR de Paperless, et apprendre quels paramètres du compte administrateur ne s'appliquent qu'une seule fois | 15 min | Non | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Découvrir l'unique variable Redis lue par Paperless, la façon dont le paramètre `redis_auth` la modifie, et pourquoi deux déploiements Paperless au sein d'un même tenant partagent une file d'attente | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, puis vérifier s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Paperless depuis la plateforme RAD, vous connecter en tant qu'administrateur généré et localiser chaque ressource provisionnée.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant le service, le job, le bucket, le secret ou la politique déployés.
- Identifier les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Redis/NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiés ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les paramètres indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** déclenche un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au moment du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** avant de démarrer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire, pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérifiez en relisant l'objet déployé.** Un apply vert prouve seulement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'point de terminaison (endpoint). Des tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Paperless-ngx (Cloud Run)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec des logs en temps réel.

2. La plateforme compile l'image Paperless dans Cloud Build, crée le mot de passe de la base de données et les deux secrets Paperless, crée le bucket `media`, exécute le job `db-init` (il crée le rôle et la base de données et accorde au rôle le schéma `public`) et démarre le service. Lors de son premier démarrage, Paperless exécute ses migrations de base de données et crée l'utilisateur administrateur avant de répondre ; la sonde de démarrage (startup probe) autorise jusqu'à environ 11 minutes pour cela. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et le build de l'image monopolisent l'essentiel du temps ; les deux sont ignorés lorsque `Services_GCP` fournit déjà la base de données et que l'image est en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms. `SERVICE_URL` est lu à partir de `PAPERLESS_URL`, car c'est l'adresse à partir de laquelle Paperless construit ses liens et qu'il approuve pour les formulaires de connexion :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~paperless" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format=json | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print(next(x['value'] for x in e if x['name']=='PAPERLESS_URL'))")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La base de référence avec les valeurs par défaut : 2 vCPU / 2 Go, exactement une instance qui reste active (`min_instance_count = 1`, `max_instance_count = 1`) avec un processeur toujours alloué (`cpu_always_allocated = true`), une sonde de démarrage et de vivacité HTTP sur `/`, le socket Cloud SQL sur `/cloudsql`, le bucket `media` monté sur `/usr/src/paperless/media`, le partage NFS monté sur `/mnt/nfs` (Paperless n'y stocke rien ; il est monté car la VM NFS exécute également le serveur Redis utilisé par Paperless), et `PAPERLESS_REDIS` pointant vers ce serveur Redis.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms (namespace) séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (ex. prod, dev, t1) — la limite est fixée par la contrainte de GCP limitant l'ID de compte de service à 30 caractères. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources. Utilisée comme solution de repli lorsque la découverte réseau ne parvient pas à déterminer la région. (ex. : 'us-central1') |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez que Paperless est opérationnel :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                  # expect 302 (to the sign-in page)
   ```

   Les deux sondes appellent `/`. Dans l'enregistrement de la variante GKE, `/` a répondu **302** pour la page de connexion et `/accounts/login/` a répondu **200** ; la même image s'exécute ici. Une instance reste active par défaut, de sorte qu'une requête après une période d'inactivité ne subit pas de temps de démarrage à froid (cold start).

2. Lisez la configuration de démarrage fournie à Paperless :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_IP','DB_NAME','DB_USER','DB_PASSWORD','PAPERLESS_REDIS','NFS_SERVER_IP','PAPERLESS_URL','PAPERLESS_ADMIN_USER','PAPERLESS_ADMIN_PASSWORD','PAPERLESS_SECRET_KEY','PAPERLESS_MEDIA_ROOT','PAPERLESS_DATA_ROOT')})"
   ```

   Attendu : `DB_HOST` est le répertoire de sockets Cloud SQL `/cloudsql/<project>:<region>:<instance>` et `DB_IP` l'IP privée de l'instance ; `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le socle (foundation) (et non `paperless`) ; `PAPERLESS_REDIS = redis://<NFS VM IP>:6379`, la même IP que `NFS_SERVER_IP` ; `PAPERLESS_URL` est `https://<service>-<project-number>.<region>.run.app` ; `PAPERLESS_ADMIN_USER = admin` ; et `DB_PASSWORD`, `PAPERLESS_ADMIN_PASSWORD` et `PAPERLESS_SECRET_KEY` sont des références de secrets. Les variables `PAPERLESS_DB*` que Paperless lit réellement ne se trouvent pas dans la révision : le script de démarrage les définit. Lorsque `DB_HOST` est un chemin de socket, il définit `PAPERLESS_DBHOST` sur `DB_IP`, si bien que sur Cloud Run, **Paperless se connecte à Cloud SQL via TCP sur l'IP privée**, et non via le socket monté.

3. Connectez-vous. Récupérez le mot de passe généré et ouvrez `$SERVICE_URL` dans un navigateur :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~paperless-admin-password" --format="value(name)" --limit=1)"
   ```

   Connectez-vous en tant que `admin` avec ce mot de passe. Importez ensuite un petit PDF ou une image (**Documents → Upload**, ou glissez-déposez le fichier sur le tableau de bord) et attendez qu'il apparaisse dans la liste des documents — le Lab 11 l'utilise pour prouver que le bucket de médias persiste. Le traitement s'effectue dans le worker en arrière-plan, qui dispose d'un processeur entre les requêtes avec les valeurs par défaut. Si vous avez modifié `min_instance_count` ou `cpu_always_allocated`, laissez la page ouverte jusqu'à l'apparition du document.

**Connectez-vous via `$SERVICE_URL`.** Paperless déduit ses origines de confiance pour les formulaires à partir de `PAPERLESS_URL`. Cloud Run dessert également le service sur une seconde adresse (le formulaire `status.url`, `https://<service>-<hash>-<region-code>.a.run.app`) ; une connexion soumise à partir de cette adresse, de l'équilibreur de charge (Lab 10) ou d'un domaine personnalisé peut être refusée avec l'erreur **403 CSRF verification failed** tandis que les pages elles-mêmes se chargent. Cela découle de la vérification des origines de Django et a été observé sur l'enregistrement de la variante GKE ; cela n'a pas été reproduit sur ce module.

4. Découvrez ce que la base de référence a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~paperless" --format="value(name)"
   # the DB password plus …-paperless-key and …-paperless-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   # gcs-$SERVICE-media and gcs-$SERVICE-backups
   ```

   **Ne faites pas pivoter le secret `…-paperless-key`** à la légère : il s'agit de la clé secrète Django de Paperless `SECRET_KEY` ; une nouvelle clé déconnectera tous les utilisateurs.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Paperless avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière IAM-deny optionnelle et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Temps :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés comme destinataires des alertes de surveillance (par exemple, ['admin@example.com']). |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module (par exemple, &#123; env = "prod", team = "engineering" &#125;). |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours d'exécution peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle de refus IAM (deny policy) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet à ces ressources. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources protégées de cette application lorsque fence_enabled est activé : la personne qui le déploie et les administrateurs d'urgence (break-glass) (par exemple, ['admin@example.com']). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "records" } # lowercase keys/values
dedicated_service_account_id = "paperless-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications d'étiquettes sur les ressources existantes et à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: paperless-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~paperless-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Paperless still starts under the new identity (secrets, DB, media bucket and Redis all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la règle IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les autorisations de l'identité de déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message indiquant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une règle de refus qui bloque tous les principals à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération lors d'une période creuse. Le vider remet Paperless sur le compte partagé.
- Le compte dédié et ses rôles de projet **sont supprimés lors de la destruction** (il est limité à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par l'apply.

---


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier la façon dont Paperless est nommé sur la plateforme, et voir ce qu'un changement de version fait et ne fait pas dans ce module.

**Vous allez :** modifier le nom d'affichage et la description et les relire · modifier `application_version` et constater que cela réétiquette l'image sans choisir la version (release) de Paperless · confirmer quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"paperless"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets. Doit être en minuscules et ne contenir aucun espace (par exemple, 'paperless'). |
| `display_name` | voir `variables.tf` | Yes | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance (par exemple, 'Paperless-ngx Document Manager'). |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif de l'application. |
| `application_version` | `"latest"` | Yes | Étiquette de version appliquée à l'image de conteneur (par exemple, '2.13.5', 'latest'). |

**Ce que chaque paramètre fait réellement dans ce module.**

- `display_name` devient le nom du tableau de bord Cloud Monitoring du déploiement, et `description` la description du service Cloud Run.
- `application_version` devient **l'étiquette (tag)** d'image et la variable `APP_VERSION`, et toute modification déclenche un build et une nouvelle révision. Cela ne choisit **pas** la version (release) de Paperless : le Dockerfile de la configuration de Paperless lit un argument de build nommé `APPLICATION_VERSION` pour sa ligne `FROM`, et la configuration de Paperless ne transmet aucun argument de build (`build_args = {}`). Par conséquent, la propre valeur par défaut du Dockerfile, `latest`, est toujours utilisée. Chaque build démarre donc à partir de `ghcr.io/paperless-ngx/paperless-ngx:latest`, quoi que vous saisissiez ici, et une reconstruction peut vous faire passer à une version de Paperless plus récente sans avertissement.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name = "Paperless (lab)"                  # free text, safe to change any time
description  = "Paperless lab walkthrough"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. La description du service et le nom du tableau de bord se mettent à jour sur place ; rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Le tableau de bord se trouve sous **Monitoring → Dashboards** avec votre nom d'affichage.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "2.13.5"` (n'importe quelle valeur) et appliquez. Un build s'exécute et une nouvelle révision est déployée avec cette étiquette, mais la version rapportée par Paperless (en bas de la barre latérale, ou `$SERVICE_URL/api/remote_version/` une fois connecté) est celle de la version qu'était `ghcr.io/paperless-ngx/paperless-ngx:latest` au moment du build. L'étape `FROM` du journal de build affiche `ghcr.io/paperless-ngx/paperless-ngx:latest`.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource, y compris le bucket de médias ; une modification crée un nouveau service, une nouvelle base de données, un nouveau bucket et de nouveaux secrets, et rend les anciens orphelins.
- Chaque reconstruction peut récupérer un Paperless plus récent, dont les migrations s'exécuteront ensuite sur votre base de données au démarrage. Effectuez une sauvegarde (Lab 7) et copiez le bucket de médias avant toute modification qui reconstruit l'image.

#### Rétablir {#revert-1}

```hcl
display_name = "Paperless-ngx - Document Management System"
description  = "Paperless-ngx - open-source document management system with OCR, full-text search, and automated tagging"
```

Laissez `application_version` sur `latest`, la valeur par défaut.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Paperless, comprendre pourquoi une instance reste active pour ses
> workers en arrière-plan, et déployer en toute sécurité avec la répartition du trafic.
> 
**Vous allez :** augmenter la mémoire · vérifier l'instance always-on et son paramètre CPU · taguer et répartir
le trafic entre les révisions · observer l'impact du passage à zéro (scale-to-zero) sur le traitement des documents.
**Durée :** 30 à 40 min · **Coût :** oui, pour la mémoire supplémentaire ; le déploiement de base facture déjà une
instance 2 vCPU 24h/24 · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `cpu_limit` | `"2000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur. Les tâches OCR sont gourmandes en CPU ; 2 vCPUs recommandés pour la production. (par ex., '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Paperless-ngx requiert un minimum de 1Gi ; 2Gi recommandés. (par ex., '2Gi') |
| `cpu_always_allocated` | `true` | Yes | Lorsque défini sur true (la valeur par défaut ici), le conteneur conserve son CPU entre les requêtes (facturation basée sur les instances). Paperless lit les documents importés et reçus par e-mail (OCR) à l'aide d'un worker dans le conteneur, souvent pendant plusieurs minutes après l'import, il a donc besoin de CPU sans requête active. Associé à min_instance_count = 1, cela coûte une instance 24h/24. Définissez sur false, avec min_instance_count = 0, pour payer uniquement lorsque le site est utilisé ; ce travail attend alors la prochaine visite. |
| `min_instance_count` | `1` | Yes | Nombre minimal de conteneurs restant actifs. Par défaut 1 : Paperless lit les documents importés et reçus par e-mail (OCR) à l'aide d'un worker dans le conteneur, souvent pendant plusieurs minutes après l'import, donc sans instance active, ce travail s'arrête lorsque personne n'utilise le site. Un conteneur s'exécute alors et est facturé 24h/24. Définissez sur 0, avec cpu_always_allocated = false, pour laisser le site en veille en cas d'inactivité : beaucoup moins cher, mais ce travail attend la prochaine visite. (par ex., 1) |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run. Sert de plafond de coût. Doit être supérieur ou égal à min_instance_count. Par défaut 1 : chaque conteneur exécute le planificateur de tâches, le récupérateur de courrier et le consommateur de dossiers de Paperless, de sorte qu'avec plusieurs instances, le même e-mail ou document pourrait être traité plusieurs fois. N'augmentez cette valeur que si vous l'acceptez. (par ex., 1) |
| `container_port` | `8000` | Yes | Port TCP sur lequel le serveur gunicorn de Paperless-ngx écoute à l'intérieur du conteneur. Par défaut 8000. |
| `execution_environment` | `"gen2"` | Yes | Environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour la prise en charge du montage GCS Fuse requis par le stockage de documents de Paperless-ngx. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pour une requête unique. L'OCR sur des documents volumineux peut être lente ; 300s ou plus recommandés. Plage valide : 0 à 3600. (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy, permettant des connexions sécurisées par socket Unix vers Cloud SQL. |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub / GHCR. |
| `traffic_split` | `[]` | Yes | Répartition du trafic entre les révisions Cloud Run pour les déploiements canaris ou bleu-vert. La somme de toutes les entrées doit être égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. |

**Notes spécifiques au module.** `cpu_limit`, `memory_limit`, `min_instance_count` et
`max_instance_count` atteignent le service via la configuration Paperless. Le serveur web
de Paperless écoute sur le port 8000 (`PAPERLESS_PORT`), donc `container_port` doit rester `8000`. Les
workers d'arrière-plan — OCR et indexation des nouveaux documents, tâches planifiées telles que la récupération des e-mails et
l'entraînement du classificateur — s'exécutent dans le même conteneur que le serveur web, de sorte que tout ce qui prive le serveur web
de ressources entre les requêtes les prive également. `timeout_seconds` limite une requête HTTP unique ; l'OCR
s'exécute dans le worker, et non dans la requête.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_always_allocated = true      # the default: the background workers keep running between requests
min_instance_count   = 1         # the default: uploads are processed while nobody is browsing
max_instance_count   = 1         # the default, one instance: see "Watch out for"
memory_limit         = "4Gi"     # headroom for OCR on large scans
traffic_split        = []
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Comptez environ 3 à 5 minutes, plus
le temps de démarrage de Paperless.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling"
```

Résultat attendu : `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'` et `cpu-throttling: 'false'`. La
première requête après une longue période d'inactivité ne subit pas de démarrage à froid (cold start) :

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"
```

**Observer l'exécution des workers.** Importez un document et observez le worker le prendre en charge ; ses lignes de journal apparaissent
dans les journaux du service aux côtés de ceux du serveur web :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep -i -E "celery|consum|redis"
```

Le texte exact dépend de la version de Paperless ; recherchez le worker Celery se connectant à
Redis ainsi qu'une tâche de consommation pour votre fichier.

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canari.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur
  la précédente :

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`.
  La connexion via une URL de tag peut être refusée avec une erreur 403 : seul `$SERVICE_URL` est approuvé pour les formulaires.
- **Le compromis du passage à zéro (scale-to-zero).** Définissez `min_instance_count = 0` et `cpu_always_allocated = false` pour
  ne payer Cloud Run que lorsque le site est utilisé. Un document que vous importez est alors stocké immédiatement, mais l'OCR
  et l'indexation ne s'exécutent que lorsqu'une instance est active et dispose de CPU, ils attendent donc la prochaine visite. Les
  valeurs par défaut évitent cela et sont indissociables : `cpu_always_allocated = true` ne s'applique que lorsqu'une
  instance existe, il nécessite donc également `min_instance_count >= 1`.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment de la planification (plan-time).

#### Points de vigilance {#watch-out-for-2}

- `cpu_always_allocated = true` associé à `min_instance_count = 1` (valeur par défaut) facture une instance complète de 2 vCPUs 24h/24 et 7j/7.
- **Une seule instance est la valeur par défaut (`max_instance_count = 1`), et ce pour une bonne raison.** Chaque
  instance exécute son propre serveur web, worker Celery, planificateur de tâches, récupérateur de courrier et consommateur de dossiers
  en interagissant avec la même file d'attente Redis et la même base de données. Par conséquent, avec plusieurs instances, le même e-mail ou
  document peut être traité plusieurs fois. Paperless conserve également son index de recherche et son modèle de classification sous
  `PAPERLESS_DATA_ROOT` (`/usr/src/paperless/data`), qui, dans ce module, se trouve sur le
  disque du conteneur de chaque instance et non sur un stockage partagé. D'après le code, un document indexé sur une instance
  n'est donc pas présent dans l'index d'une autre instance, et chaque nouvelle instance démarre sans index. Ce point n'a
  pas été mesuré. N'augmentez `max_instance_count` que si vous acceptez ces deux aspects.
- `memory_limit` doit rester supérieur ou égal à 512Mi (la limite minimale pour Cloud Run gen2) ; les recommandations du module
- préconisent au moins 1Gi pour Paperless et 2Gi sont recommandés. L'OCR sur des scans volumineux de plusieurs pages nécessite davantage de ressources.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité (uptime check) du Lab 14.

#### Rétablir {#revert-2}

```hcl
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
memory_limit         = "2Gi"
traffic_split        = []
```

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quelles réseaux peuvent atteindre l'URL `run.app` de Paperless et exiger une connexion Google avant qu'quiconque ne voie la page de connexion de Paperless.

**Vous allez :** restreindre l'ingress et observer le 404 distinct · choisir un mode d'egress · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic peuvent atteindre le service Cloud Run. Utilisez 'all' pour un accès public. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | **Non** | Active l'Identity-Aware Proxy pour exiger une authentification par identité Google avant d'accéder à Paperless-ngx. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/accounts/login/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/accounts/login/` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : un appel non authentifié vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion Paperless.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` montre
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est voulu : activer IAP supprime l'accès public lors du même apply, donc un échec ultérieur laisserait Paperless accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Paperless (récupération d'e-mails depuis un serveur IMAP, appels vers d'autres systèmes) via Cloud NAT. Vérifiez que le service répond toujours par 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'invoker manquante ; la propre page 404 de Paperless = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le `enable_cdn` du lab 10.
- IAP ajoute une connexion en amont de Paperless ; Paperless exige toujours sa propre authentification derrière celle-ci, et les clients API utilisant un token Paperless doivent désormais également passer par IAP.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP rétablit la liaison d'invoker public.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · voir une variable en texte clair portant un nom d'identifiant être convertie en secret · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées à l'exécution. À utiliser pour la configuration non sensible de Paperless-ngx. (par ex., &#123; PAPERLESS_OCR_LANGUAGE = "deu+eng" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager. (par ex., '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui respecte les règles d'organisation limitant l'emplacement) :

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code Socle ; cette étape n'a pas été relancée sur ce module.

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
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et faites un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier des sauvegardes de base de données, en lancer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage dans un bucket) · **Prérequis / configuration externe :** aucun ; une restauration nécessite un dump personnel dans le bucket de sauvegardes.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression cron définissant le moment où s'exécute le job de sauvegarde automatisé de la base de données. Laissez vide pour désactiver (par exemple, '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegardes GCS (par exemple, 7). |
| `enable_backup_import` | `false` | **No** | Déclenche un job unique d'import de base de données lors du déploiement. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'import du fichier de sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, et non un URI gs:// : le module construit l'URI lui-même. Importez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (par exemple, 'backup.sql', '2024-01-15-dump.sql.gz'). |

**Il n'y a pas d'exemple de dump pour Paperless.** `backup_file` nomme un fichier à l'intérieur de `gs://gcs-$SERVICE-backups/`, et rien n'en prépare un. Activer `enable_backup_import` sans avoir préalablement importé de dump crée donc un job d'import sans fichier à lire. La restauration elle-même n'a pas été exécutée sur ce module.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une unique règle de cycle de vie qui supprime uniquement `unfinished-backups/` au bout de 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime dans `backups/` les archives plus anciennes et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'export.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le parcours planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lue dans le code, non exécutée sur ce module).** Une sauvegarde va uniquement dans une base de données **vide** ; sur un site qui contient des données, l'import s'arrête et ne modifie rien. Créez donc un second déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`.

#### Points de vigilance {#watch-out-for-5}

- Le dump de la base de données n'inclut pas les documents eux-mêmes : les originaux, les PDF archivés et les miniatures sont des objets stockés dans `gs://gcs-$SERVICE-media`. Copiez également ce bucket pour une sauvegarde complète, et assurez-vous que les deux proviennent du même instant.
- Un dump provenant d'une version de Paperless plus récente que celle en cours d'exécution risque de ne pas se charger ; les migrations Paperless ne vont que de l'avant.
- `backup_file` est un nom de fichier, pas un URI.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, voir ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion via Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une version à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40 min ou plus (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur (trigger) Cloud Build pour un déploiement automatisé lors d'un push de code. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (par exemple, 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Yes | Jeton d'accès personnel (Personal Access Token) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Exclusif avec github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Fait basculer la CI/CD vers un pipeline Google Cloud Deploy géré. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et se configure dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe) :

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

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence à la politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été relancée sur ce module.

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

- **Règles de protection (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des différentes étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second parcours de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image de la même manière que le parcours direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Configurez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez définis). Le service supprime sa référence à la politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql`. Ce lab utilise le bucket des sauvegardes, `gcs-$SERVICE-backups`, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL (sans le préfixe gs://). |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe du chemin d'accès dans le bucket GCS à partir duquel les scripts SQL sont exécutés. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute des scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue clairement :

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

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

- Chaque `.sql` situé sous le préfixe s'exécute lors de chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.
- Ne modifiez pas les tables de Paperless de cette manière : les migrations de Paperless gèrent ce schéma, et son index de recherche ne verrait pas la modification. Utilisez l'interface web ou l'API REST pour les données.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Paperless derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à
Paperless sur un nom d'hôte automatique `nip.io` · prouver que les sondes d'XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert
mondiale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active un pare-feu WAF Cloud Armor placé derrière un équilibreur de charge HTTPS mondial. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste de noms de domaines personnalisés à associer à l'équilibreur de charge. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP mondiale,
certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes supplémentaires.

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

# Paperless through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/accounts/login/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/accounts/login/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/accounts/login/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"                   # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le débit, et les deux
URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `paperless.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["paperless.<your-domain>"]`. Surveillez le certificat à l'aide de
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/accounts/login/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/static/<a file>" | grep -i -E "age|cache"` lors
  de requêtes répétées ; récupérez le nom d'un fichier réel sous `/static/` dans le code source de la page de connexion.
- `enable_cdn = true` avec Cloud Armor désactivé échoue au plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles du WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- **La connexion sur le nouveau nom d'hôte peut échouer avec l'erreur 403 CSRF verification failed** — les pages se chargent,
  mais les envois de formulaires sont refusés, car Paperless déduit ses origines de confiance à partir de `PAPERLESS_URL`,
  qui ne mentionne que l'URL `run.app`. Paperless documente `PAPERLESS_CSRF_TRUSTED_ORIGINS` (une
  liste séparée par des virgules) pour les origines supplémentaires ; ajoutez-la dans `environment_variables` (Lab 6) sous la forme
  `PAPERLESS_CSRF_TRUSTED_ORIGINS = "https://<LB_HOST or your domain>"`. Ni l'échec ni
  cette surcharge n'ont été testés sur ce module.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre valeur
`ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** trouver où Paperless conserve ses fichiers, ajouter un compartiment (bucket) et un deuxième montage GCS Fuse sans perdre le montage média, et prouver qu'un document stocké survit à une nouvelle révision.

**Vous allez :** lire le montage média · ajouter un compartiment et un montage (en réitérant le montage média) · forcer une nouvelle révision et relire le document · comprendre pourquoi le NFS reste activé et ce qui se trouve encore sur le disque du conteneur.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** le document que vous avez importé lors de la tâche 2. Les deux options CMEK créent un trousseau de clés (key ring) et des clés KMS ; elles n'ont pas été testées dans le test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des compartiments GCS. |
| `storage_buckets` | `[]` | **Non** | Liste de compartiments GCS supplémentaires à provisionner. Le compartiment média de Paperless-ngx est créé automatiquement. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Requis lorsque enable_redis est défini sur true et qu'aucun redis_host externe n'est fourni. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté (par ex. '/mnt/nfs'). |
| `nfs_instance_name` | `""` | **Non** | Nom d'une machine virtuelle (VM) GCE NFS existante à utiliser. Laissez vide pour en découvrir une automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé (par ex. 'app-nfs'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Compartiments GCS à monter en tant que volumes du système de fichiers via GCS Fuse. Un volume média par défaut est monté automatiquement sur /usr/src/paperless/media pour le stockage persistant des documents. Nécessite l'environnement d'exécution gen2. Vos propres entrées y sont ajoutées. |
| `manage_storage_kms_iam` | `false` | **Non** | Lorsque défini sur true, crée un trousseau de clés KMS CMEK et active le chiffrement CMEK sur tous les compartiments de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Lorsque défini sur true, active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

**Où Paperless stocke ses données.** Les métadonnées, les balises (tags) et les utilisateurs des documents se trouvent dans PostgreSQL. Les documents eux-mêmes — originaux, PDF archivés et miniatures — vont dans le répertoire racine des médias de Paperless, `/usr/src/paperless/media`, que la configuration de Paperless monte depuis le compartiment `gcs-$SERVICE-media` avec GCS Fuse (en tant qu'uid/gid 1000, l'utilisateur sous lequel Paperless s'exécute). Deux autres répertoires Paperless se trouvent **sur le propre disque du conteneur** et ne survivent pas à une instance : la racine des données `/usr/src/paperless/data` (index de recherche, modèle de classification, journaux) et le répertoire d'ingestion `/usr/src/paperless/consume`. Le commentaire du module indique que la racine des données est reconstruite au démarrage ; cela n'a pas été mesuré. Le partage NFS situé à `nfs_mount_path` ne contient rien de propre à Paperless : il est monté car `enable_redis` utilise le serveur Redis qui s'exécute sur la même VM NFS.

**Le montage média est conservé lorsque vous listez votre propre `gcs_volumes`.** Vos entrées y sont ajoutées. Seule une entrée comportant `mount_path = "/usr/src/paperless/media"` prend sa place. (Lu à partir du code ; non réexécuté.)

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },   # added to the module's media bucket
]
gcs_volumes = [
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-exports` et déploie une nouvelle révision avec les deux montages. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /usr/src/paperless/media, gcs-$SERVICE-exports at /mnt/exports,
# the NFS volume at /mnt/nfs and /cloudsql
gcloud storage ls -r "gs://gcs-$SERVICE-media/" | head      # your Task 2 document (documents/originals/…)
```

**Écrire, redémarrer, lire.** Le document de la tâche 2 se trouve déjà dans le compartiment. Forcez une nouvelle révision et ouvrez à nouveau le document dans Paperless — l'aperçu et le téléchargement fonctionnent toujours :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage ls -r "gs://gcs-$SERVICE-media/" | head      # the objects are still there
```

La **mise à jour** (Update) suivante supprime à nouveau `LAB_RESTART` ; cela est inoffensif. Cette persistance n'a pas été mesurée sur ce module ; le mécanisme de montage est celui vérifié sur `Odoo_CloudRun`.

#### Explorer plus en détail {#explore-further-9}

- Recherchez un mot de votre document après le redémarrage. Si l'index de recherche de la nouvelle instance est vide ou obsolète, il s'agit de la racine des données sur le disque du conteneur (ci-dessus), et non de documents perdus.
- `manage_storage_kms_iam = true` chiffre les compartiments avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne placez pas votre propre volume à `/usr/src/paperless/media`** à moins que son compartiment ne contienne les fichiers : il prend la place du montage média et nécessite les options `uid=1000` et `gid=1000`, car Paperless s'exécute en tant qu'uid 1000 et doit pouvoir y écrire.
- **Ne déposez pas de fichiers dans le répertoire d'ingestion en espérant qu'ils y restent :** il se trouve sur le disque du conteneur. Importez-les plutôt via l'interface web ou l'API.
- **Ne désactivez pas `enable_nfs` tant que `enable_redis` est activé et que `redis_host` est vide :** Redis se trouve sur la VM NFS, et la file d'attente des tâches de Paperless en a besoin. Un champ `/mnt/nfs` vide est normal ici et ne prouve pas que le partage est inutilisé.
- Le compartiment `media` existe indépendamment de ce que vous transmettez dans `storage_buckets`. Un compartiment que vous ajoutez puis retirez de la liste est supprimé avec son contenu (`force_destroy` est défini sur true par défaut).

#### Retour arrière {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Le montage média de la configuration de Paperless revient de lui-même ; `gcs-$SERVICE-exports` est supprimé.

---

### Lab 12 — Base de données (Group 12) {#lab-12--database-backend-group-12}

> **Objectif :** identifier l'identité de la base de données de Paperless, voir quels paramètres la nomment réellement et faire pivoter son mot de passe automatiquement sans perturber Paperless.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à partir de la révision · confirmer quelles variables sont inertes · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Paperless-ngx nécessite PostgreSQL. |
| `db_name` | `"paperless"` | Oui | Nom de la base de données PostgreSQL à créer pour Paperless-ngx (par ex. 'paperless'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"paperless"` | Oui | Nom de l'utilisateur PostgreSQL créé pour Paperless-ngx (par ex. 'paperless'). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16–64 (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données contient toujours l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même comportement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après une rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run (par ex. 90). |

**`db_name` et `db_user` ne nomment rien.** La configuration de Paperless les transmet, mais le socle crée toujours la base de données et l'utilisateur avec des noms dérivés du nom du service (`$SERVICE`, les tirets devenant des underscores) et les injecte en tant que `DB_NAME` et `DB_USER` ; le script de démarrage les copie dans `PAPERLESS_DBNAME` et `PAPERLESS_DBUSER`. Laissez ces deux valeurs à leurs défauts. Paperless n'a besoin d'aucun alias : le script de démarrage effectue la correspondance. La seule variable d'alias que ce module transmet, `db_password_env_var_name` (Annexe), ajoute simplement une seconde copie du mot de passe sous un autre nom.

**Comment Paperless accède à la base de données sur Cloud Run.** Le socket est monté sur `/cloudsql`, mais le script de démarrage définit `PAPERLESS_DBHOST` sur `DB_IP` dès que `DB_HOST` est un chemin de socket, de sorte que Paperless se connecte via TCP à l'adresse IP privée de l'instance sur le port 5432.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour (Update)**. Ajoute le job de rotation, un service de répartition (dispatcher), un déclencheur Eventarc et un compte de service de rotation dédié (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à voir `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_IP` = l'IP privée, `DB_NAME` et `DB_USER` égaux au nom du service avec des underscores, et `DB_PASSWORD` en tant que référence de secret. Procédez maintenant à la rotation :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne indiquant que la rotation est terminée, une nouvelle version `ENABLED` et la précédente `DISABLED`. Paperless lit le mot de passe lorsqu'une instance démarre. Forcez une nouvelle instance (appliquez une **Mise à jour** avec une modification inoffensive telle que `environment_variables = { ROTATION_CHECK = "1" }`), connectez-vous et ouvrez la liste des documents — cela permet de lire la base de données. Vérifiez les journaux pour détecter d'éventuelles erreurs de connexion :

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|OperationalError"
```

#### Explorer plus en détail {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données contient toujours l'ancien. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
- **Ne modifiez pas `database_type`.** Paperless est configuré pour PostgreSQL ici (`PAPERLESS_DBENGINE = postgresql`).

#### Retour arrière {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent.

---

### Lab 13 — Jobs d'initialisation et contrôles de santé (Groupe 13) {#lab-13--initialization-jobs--health-checks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels autour de Paperless à côté du job intégré `db-init` du module, et découvrir ce qu'ajoute `additional_services`.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · lire les deux exécutions dans l'ordre · comprendre `additional_services` et l'option Tika/Gotenberg pour laquelle il est décrit.
**Durée :** 20 à 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. |
| `additional_services` | `[]` | Oui | Liste de services Cloud Run additionnels à déployer en parallèle de Paperless-ngx. À utiliser pour ajouter Gotenberg (conversion de documents) ou Tika (extraction de contenu). |

**Ce que le module exécute par défaut.** Un job, `db-init` (image `postgres:15-alpine`, script `db-init.sh` issu de la configuration Paperless). Il attend PostgreSQL, crée ou met à jour le rôle avec le mot de passe actuel, crée la base de données appartenant à ce rôle, et accorde au rôle le schéma `public` ; il s'exécute à chaque apply. Les migrations propres à Paperless et l'utilisateur administrateur ne sont pas des jobs d'initialisation : l'image les exécute à chaque démarrage d'une instance. Avant le 18-11-2026, le wrapper Cloud Run ne transmettait pas `initialization_jobs`, et le placeholder du socle portant le même nom s'exécutait à la place ; la référence réutilisée est antérieure au correctif (voir *What was tested*).

**`additional_services`** ajoute des services Cloud Run séparés à côté de Paperless. La configuration Paperless n'en définit aucun (`PAPERLESS_TIKA_ENABLED = false`), et les workers de Paperless n'en sont pas : ils s'exécutent au sein du conteneur principal. La description de la variable suggère Apache Tika et Gotenberg, que Paperless peut utiliser pour traiter des documents Office et des e-mails ; leur utilisation nécessite également de configurer `PAPERLESS_TIKA_ENABLED`, `PAPERLESS_TIKA_ENDPOINT` et `PAPERLESS_TIKA_GOTENBERG_ENDPOINT` avec les URLs de ces services dans `environment_variables` (Lab 6). Cette combinaison n'a pas été testée sur ce module. Le comportement du socle pour les services fournis par l'appelant est vérifié sur `App_CloudRun` ; sur Cloud Run, un service frère doté d'une entrée interne n'est atteint qu'avec `vpc_egress_setting =
"ALL_TRAFFIC"` (Lab 5).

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
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker` et exécute la chaîne dans l'ordre. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Creating|Granting|DB Init complete"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"
```

Attendu : les deux jobs ont réussi et `lab-marker` s'est terminé après `db-init` ; le log `db-init` contient les lignes propres à Paperless (`Creating User …`, `PostgreSQL DB Init complete.`), et non `Sample DB Init complete`.

#### Pour aller plus loin {#explore-further-11}

- Définissez `execute_on_apply = false` sur `lab-marker` : le job est toujours créé, mais l'apply ne l'exécute plus ; exécutez-le avec `gcloud run jobs execute "$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" --wait`.

#### Points de vigilance {#watch-out-for-11}

- Les jobs que vous listez dans `initialization_jobs` s'exécutent **en parallèle** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- `script_path` est résolu à partir du répertoire du module du socle, comme illustré.
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512Mi.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
additional_services = []
```

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre comment les sondes de Paperless sont configurées, obtenir un test de disponibilité qui vous alerte, et ajouter votre propre alerte de métrique.

**Vous allez :** lire les sondes en direct · voir quelles variables de sonde sont actives · créer un test de disponibilité sur `/accounts/login/` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (un test de disponibilité) · **Prérequis :** `min_instance_count >= 1` (la valeur par défaut) pour le test de disponibilité, et `support_users` (Lab 2) pour les notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. Paperless-ngx sert la page de connexion sur '/'. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 10, failure_threshold = 60 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Cloud Monitoring pour Paperless-ngx. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service via la configuration Paperless. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** dans ce module. Les valeurs par défaut sont des sondes HTTP sur `/`, qui redirige vers la page de connexion : la sonde de démarrage démarre après 60 secondes et autorise 60 échecs espacés de 10 secondes (environ 11 minutes, pour les migrations du premier démarrage) ; la sonde de vivacité s'exécute toutes les 30 secondes. La référence a été déployée avec ces sondes. Un test de disponibilité est plus strict qu'une sonde et passe par le frontal de Cloud Run, donnez-lui donc `/accounts/login/`, qui répond **200** (enregistrement de la variante GKE).

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # the default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/accounts/login/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "paperless-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 50
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : les deux sondes sur `/` ; un test de disponibilité `$SERVICE-uptime-check` sur `/accounts/login/` ; une politique `$SERVICE-paperless-request-volume`.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé, de manière délibérée.
- Modifiez `startup_probe_config` et constatez qu'aucun changement n'intervient sur la révision.

#### Points de vigilance {#watch-out-for-12}

- Maintenez une fenêtre de sonde de démarrage longue : une mise à niveau de Paperless (Lab 3) peut passer plusieurs minutes en migrations, et une révision qui ne passe jamais maintient le trafic sur la précédente.
- Sondez un chemin qui ne nécessite aucune connexion. `/accounts/login/` est public ; la plupart des autres pages y redirigent, et l'API répond 401 en l'absence de jeton.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 15 — Paramètres du module (Groupe 15) {#lab-15--module-settings-group-15}

> **Objectif :** configurer le fuseau horaire et la langue OCR de Paperless, et comprendre quels paramètres du compte administrateur ne s'appliquent qu'une seule fois.

**Vous allez :** modifier le fuseau horaire et la langue OCR puis les relire · constater que les paramètres de l'utilisateur administrateur n'agissent qu'au premier démarrage · créer un second administrateur via `admin_user`.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `time_zone` | `"UTC"` | Oui | Fuseau horaire pour les horodatages de documents Paperless-ngx et les tâches planifiées. Utilisez un identifiant TZ valide (par exemple, 'UTC', 'Europe/London', 'America/New_York'). |
| `ocr_language` | `"eng"` | Oui | Langue OCR principale pour Tesseract. Utilisez le code ISO 639-2/T. Combinez plusieurs langues avec '+' (par exemple, 'eng', 'deu', 'fra+eng'). |
| `admin_user` | `"admin"` | Oui | Nom d'utilisateur pour le compte administrateur Paperless-ngx créé automatiquement au premier démarrage (par exemple, 'admin'). |
| `admin_email` | `"admin@example.com"` | Oui | Adresse e-mail du compte administrateur Paperless-ngx créé automatiquement (par exemple, 'admin@example.com'). |

**Ce que fait réellement chaque paramètre.**

- `time_zone` devient `PAPERLESS_TIME_ZONE`, la zone utilisée par Paperless pour les dates de documents et ses
  tâches planifiées ; elle prend effet lors de la révision suivante.
- `ocr_language` devient `PAPERLESS_OCR_LANGUAGE`, la ou les langues Tesseract utilisées par l'OCR pour les nouveaux
  documents. Cela ne relance pas l'OCR sur les documents déjà stockés. Une langue dont les données Tesseract ne sont pas
  présentes dans l'image ne peut pas être utilisée ; Paperless documente une variable `PAPERLESS_OCR_LANGUAGES` distincte
  qui installe des packs de langues supplémentaires au démarrage du conteneur (définissez-la dans
  `environment_variables`, lab 6). Cela n'a pas été testé sur ce module.
- `admin_user` et `admin_email` deviennent `PAPERLESS_ADMIN_USER` et `PAPERLESS_ADMIN_MAIL` ; le
  mot de passe est le secret `PAPERLESS_ADMIN_PASSWORD` généré. Au démarrage, l'image crée un
  super-utilisateur avec ce nom et ce mot de passe **uniquement si aucun utilisateur de ce nom n'existe**. Modifier
  `admin_email` par la suite ne change donc rien pour un utilisateur existant, et modifier `admin_user`
  crée un super-utilisateur **supplémentaire** doté du même mot de passe généré ; l'ancien n'est ni
  renommé ni supprimé.
- Le mot de passe généré reste dans Secret Manager. Le modifier dans les paramètres propres de Paperless est la
  bonne manière de procéder ; le secret devient alors obsolète.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
time_zone    = "Europe/London"
ocr_language = "deu+eng"            # German and English
admin_user   = "labadmin"
admin_email  = "<your-admin-email>"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Une nouvelle révision avec les nouvelles valeurs (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Non vérifié sur aucun module :* ces quatre paramètres appartiennent à Paperless et n'ont pas été testés dans le cadre d'un test de référence.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" \
  | grep -A1 -E "PAPERLESS_TIME_ZONE|PAPERLESS_OCR_LANGUAGE|PAPERLESS_ADMIN_USER|PAPERLESS_ADMIN_MAIL"
```

Attendez-vous à `PAPERLESS_TIME_ZONE = Europe/London`, `PAPERLESS_OCR_LANGUAGE = deu+eng` et
`PAPERLESS_ADMIN_USER = labadmin`. Connectez-vous en tant que `labadmin` avec le même mot de passe généré que
`admin` ; les deux comptes existent désormais (**Settings → Users & Groups**). Importez un document en allemand et
vérifiez son onglet de contenu pour y trouver le texte reconnu.

#### Pour aller plus loin {#explore-further-13}

- Modifiez uniquement `admin_email` dans un sens puis dans l'autre : rien ne change pour les utilisateurs existants.

#### Points de vigilance {#watch-out-for-13}

- Supprimez les utilisateurs administrateurs dont vous n'avez plus besoin directement dans Paperless ; le module n'en supprime jamais aucun.
- `time_zone` doit être un nom de zone IANA valide, et `ocr_language` doit nommer des langues que l'image
  peut utiliser ; une valeur erronée peut empêcher Paperless de démarrer ou provoquer l'échec de l'OCR sur chaque document.
  Une révision qui ne devient jamais prête ne reçoit aucun trafic.

#### Rétablir {#revert-13}

```hcl
time_zone    = "UTC"
ocr_language = "eng"
admin_user   = "admin"
admin_email  = "admin@example.com"
```

Supprimez l'utilisateur `labadmin` dans Paperless si vous n'en avez plus besoin.

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** découvrir le paramètre Redis réellement lu par Paperless, voir comment l'attribution d'un mot de passe le modifie, et comprendre pourquoi deux déploiements Paperless au sein d'un même locataire partageraient une même file d'attente.

**Vous allez :** lire les variables Redis injectées · voir laquelle est utilisée par Paperless · découvrir ce que
`redis_auth` ajoute et supprime.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis en tant que courtier de tâches Celery et backend de résultats pour Paperless-ngx. Requis pour le traitement des documents en arrière-plan. Lorsqu'il est défini sur true et qu'aucun redis_host n'est fourni, utilise par défaut l'adresse IP du serveur NFS. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'adresse IP du serveur NFS par défaut. Remplacez par une instance Memorystore pour la production (par exemple, '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par exemple, '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'authentification n'est pas requise. Traité comme une donnée sensible. La définition d'une valeur MODIFIE également ce que le socle injecte : tant qu'elle est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois définie, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce que Paperless utilise.** Les workers Celery de Paperless utilisent Redis comme courtier et stockage de résultats,
de sorte que le traitement en arrière-plan ne fonctionne pas sans lui. Paperless lit une seule variable,
`PAPERLESS_REDIS`. La configuration de Paperless la construit sous la forme `redis://<host>:<port>`, où
l'hôte est `redis_host` ou, s'il est vide, la machine virtuelle NFS (le socle renseigne son adresse au
moment du déploiement). `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL`, également injectées par le socle, ne sont
pas lues par Paperless.

**Un seul Paperless par locataire.** Mesuré le 18/11/2026 sur un locataire de test : le Celery de Paperless utilise le Redis
**partagé** du locataire, base de données 0, avec le nom de file d'attente par défaut `celery`
(`_kombu.binding.celery`). Deux déploiements Paperless au sein d'un même locataire partageraient par conséquent une seule et même file
d'attente de tâches, et le worker de l'un pourrait récupérer les tâches de l'autre. Le module ne dispose d'aucun paramètre permettant
de les isoler. Conservez un seul déploiement Paperless par locataire, ou attribuez à un second déploiement son propre serveur Redis
via `redis_host`.

#### Étape 1 — Configurer {#step-1--configure-14}

Lisez d'abord les variables ; rien ne doit être modifié pour cela. Pour observer le chemin d'accès du mot de passe, définissez
`redis_auth` — mais uniquement en association avec un `redis_host` qui possède réellement ce mot de passe :

```hcl
enable_redis = true
redis_host   = "<your-redis-ip>"        # a Redis server on the same VPC that requires a password
redis_auth   = "<its-password>"
```

Le Redis de la machine virtuelle NFS partagée n'a pas de mot de passe ; sur le serveur partagé, lisez le tableau ci-dessous au lieu d'appliquer cette configuration.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Crée les secrets du mot de passe Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `PAPERLESS_REDIS = redis://<NFS VM IP>:6379` en texte brut ; ainsi que `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL`, ignorés par Paperless |
| défini | `PAPERLESS_REDIS` sous forme de référence secrète (`…-paperless-redis-url`, l'URL incluant le mot de passe) ; `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH` sous forme de référence secrète — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide.

#### Pour aller plus loin {#explore-further-14}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans
  serveur NFS détectable : le plan échoue, car aucun hôte n'est disponible pour prendre le relais.

#### Points de vigilance {#watch-out-for-14}

- **Définissez `redis_auth` uniquement en même temps que `redis_host`.** Si `redis_host` est vide, l'URL secrète
  conserve un espace réservé `$(NFS_SERVER_IP)` (le socle ne remplit les espaces réservés que dans les variables
  en clair), et le script de démarrage reconstruit l'URL à partir de `NFS_SERVER_IP` sans le mot de passe.
  Le Redis de la machine virtuelle NFS partagée ne requiert aucun mot de passe, ce point ne concerne donc que les instances Redis protégées par mot de passe sur cette machine virtuelle.
- `redis_port` et `redis_auth` décrivent le serveur mais ne le modifient pas.
- Ne définissez pas `enable_redis = false` : les workers d'arrière-plan de Paperless ont besoin de Redis, et les documents
  ne seraient plus traités.

#### Rétablir {#revert-14}

```hcl
redis_host = ""
redis_auth = ""
```

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20–30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien en externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai, les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs en mode détaillé pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-15}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans Logs Explorer — elle n'existe que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-15}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle relève donc d'une modification de configuration et non d'une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est buildée ou mise en miroir, et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` sont également réexécutés à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée n'utilise généralement que des adresses IP privées. Utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance dispose d'une adresse IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Surveiller les quotas régionaux.** Un service permanent (always-on) monopolise le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou le Logs Explorer :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres du Logs Explorer :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du CPU
   et de la mémoire. Le module crée des règles d'alerte CPU et mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (Lab 14) ; vérifiez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas selon la charge de travail déployée à l'intérieur
du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses
  journaux à la recherche d'erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité (liveness probe) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — erreur 404 de l'application, erreur 404 de Google (`run.invoker` manquant ou chemin géré par le front-end tel que `/healthz`), ou erreur 404 d'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible par le compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant modifié `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` suivante correspond à une nouvelle tentative non SSL de psql, et non à un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **L'application a perdu son URL Redis :** définir `redis_auth` retire `REDIS_URL` (Lab 21).
- **Échec du test de disponibilité (uptime check) sur un service sain :** il teste `/healthz` via le front-end ; utilisez un chemin desservi par l'application (Lab 14). Aucun test de disponibilité du tout : `min_instance_count` vaut 0, le service passe donc à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit grâce à un cycle écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain mais reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour s'appliquer après l'apply (Lab 10).
- **Échec du plan sur IAP, la barrière de protection (fence) ou une combinaison de fonctionnalités :** lisez le message — ces contrôles s'exécutent avant toute modification (Labs 5, 2, 10).
- **Échec du build ou de la mise en miroir de l'image :** consultez l'historique Cloud Build pour afficher le journal du build défaillant
  sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et
  assurez-vous que tous les secrets référencés existent dans Secret Manager. Lorsqu'une barrière de protection est active, toute identité extérieure à `fence_administrators` se voit refuser l'accès par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de CPU Cloud Run régional est épuisé par les services permanents ; réduisez la voilure des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître
les spécificités liées à certains paramètres.

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne possède pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket disparaissent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans conséquence |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagé ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec l'erreur `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** (supprimer).

---

### Paperless-specific notes {#paperless-specific-notes}

- **Day 2 — upgrades.** L'image est toujours construite à partir de
  `ghcr.io/paperless-ngx/paperless-ngx:latest` (Lab 3), de sorte que tout nouveau build peut mettre à jour Paperless,
  et ses migrations s'exécutent au démarrage suivant. Effectuez d'abord une sauvegarde de la base de données (Lab 7) et copiez le bucket de médias.
- **Day 2 — background processing.** Avec les valeurs par défaut, une instance reste active, de sorte que l'OCR et l'indexation des nouveaux documents, la récupération des e-mails et d'autres tâches planifiées s'exécutent sur un site inactif. Avec
  `min_instance_count = 0`, ils ne s'exécutent que lorsqu'une instance est active et dispose de processeur (Lab 4).
- **Day 2 — one Paperless per tenant.** Un deuxième déploiement Paperless dans le même locataire partagerait la file d'attente Celery du premier sur le Redis partagé (Lab 21).
- **Troubleshoot — documents uploaded but never processed.** Lisez le journal du service pour les lignes de connexion du worker Celery et de Redis (Lab 4), vérifiez `PAPERLESS_REDIS` (Lab 21) et n'oubliez pas qu'avec `min_instance_count = 0`, rien ne s'exécute entre les requêtes.
- **Troubleshoot — 403 CSRF verification failed at sign-in.** Vous utilisez une adresse autre que
  `PAPERLESS_URL` (Task 2, Lab 10).
- **Troubleshoot — `password authentication failed` on start-up.** Lisez le dernier journal d'exécution
  `$SERVICE-db-init` (Lab 13). S'il contient `Sample DB Init complete`, le déploiement a été appliqué pour la dernière fois avant que le wrapper ne transfère `initialization_jobs` ; appliquez un **Update** (mettre à jour) pour exécuter le script propre à Paperless.
- **Troubleshoot — documents disappear.** Vérifiez que le montage des médias est toujours sur
  `/usr/src/paperless/media` (Lab 11) ; une entrée qui vous est propre dans
  `gcs_volumes` au même chemin prend sa place. Les fichiers déposés dans le répertoire de consommation se trouvent sur le disque du conteneur et sont perdus avec l'instance.
- **Tear down.** La suppression du déploiement supprime le bucket de médias et tous les documents stockés ; copiez-le d'abord si vous avez besoin des fichiers.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | `"https://docs.paperless-ngx.com"` | **No** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **No** | Répertorie les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **No** | Carte explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à un Cloud Memorystore / Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **No** | Répertorie les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | voir `110` | **No** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **No** | Impose une vérification du solde des crédits avant le déploiement. Si la valeur est vraie, les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **No** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **No** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai pour qu'il soit répertorié publiquement dans le catalogue ; faux le réserve aux utilisateurs autorisés uniquement. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **No** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. |
| `shared_users` | voir `[]` | **No** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **No** | Liste des utilisateurs responsables de l'apport d'un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à emprunter (impersonation) lors de l'appel d'API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `backup_uri` | `""` | **No** | Non utilisé : l'importation lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier ceci ne change rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP / de bouclage (loopback) que la communication de service à service de Cloud Run ne peut pas acheminer, par exemple un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des traits de soulignement). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom explicite pour l'interface utilisateur de la plateforme et les tableaux de bord. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI d'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | `custom` compile l'image Paperless avec Cloud Build ; `prebuilt` déploie `container_image` tel quel. |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur / mémoire (optionnel `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Idem ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant de s'interrompre. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai externe du build. Réglez-le au moins sur les multiplicateurs de délai d'expiration de la tâche du job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'elle est appelée à partir d'un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche de texte par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'elle est appelée à partir d'un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **No** | CIDR du sous-réseau principal du VPC **intégré (inline)** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **No** | Cible une instance spécifique au lieu d'effectuer une découverte. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Paperless avec son propre compte de service au lieu de celui partagé du tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, et voir ce que `application_version` modifie et ne modifie pas dans ce module |
| Lab 4 — Exécution et passage à l'échelle | Dimensionner le CPU et la mémoire, comprendre pourquoi une instance reste active pour les workers d'arrière-plan de Paperless, découvrir ce que coûte le fait de le laisser se mettre en veille, et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant Paperless |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et depuis Secret Manager, observer une variable nommée d'après des identifiants être déplacée automatiquement vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en lancer une à la demande, et identifier le fichier qu'une restauration lit réellement |
| Lab 8 — CI/CD et intégration GitHub | Activer l'autorisation binaire et relire la politique associée ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Disposer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer Paperless derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajouter des buckets et un point de montage GCS Fuse sans perdre le montage des médias, et prouver qu'un document stocké survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de Paperless, identifier les paramètres qui les nomment réellement, et exécuter de bout en bout une rotation automatique des mots de passe |
| Lab 13 — Jobs d'initialisation et sondes de santé | Étendre la chaîne de jobs d'init sans perdre `db-init`, et découvrir ce que `additional_services` peut apporter (Tika, Gotenberg) |
| Lab 14 — Observabilité et santé | Lire les sondes de Paperless, créer un test de disponibilité (uptime check) sur un chemin qui renvoie 200, et ajouter une règle d'alerte personnalisée |
| Lab 15 — Paramètres du module | Configurer le fuseau horaire et la langue OCR de Paperless, et apprendre quels paramètres utilisateur administrateur n'agissent qu'une seule fois |
| Lab 21 — Cache Redis | Découvrir l'unique variable Redis que Paperless lit, la manière dont le paramètre `redis_auth` la modifie, et pourquoi deux déploiements Paperless dans un même tenant partagent une file d'attente |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer la journalisation détaillée des audits, et tenter de configurer un périmètre VPC-SC tout en vérifiant s'il a réellement été créé |
