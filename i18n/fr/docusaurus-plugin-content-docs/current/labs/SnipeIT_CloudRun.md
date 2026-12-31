---
title: "SnipeIT sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez SnipeIT sur Cloud Run dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/SnipeIT_CloudRun.md @ ce7fdd13 sha256:7c6c1b7ea5bf -->

# Snipe-IT sur Cloud Run — Guide de lab {#snipe-it-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/SnipeIT_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (Tâches 1 à 2) environ 35 à 50 minutes, la plus grande partie consistant à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Snipe-IT est un système de gestion des actifs informatiques (ITAM) gratuit et open-source : matériel, licences, accessoires et consommables, attribués à des personnes et des emplacements, avec un historique d'audit. C'est une application Laravel (PHP) adossée à MySQL. Le module **Snipe-IT on Cloud Run** déploie l'image officielle préconstruite (`snipe/snipe-it:<application_version>`, tag par défaut `v8.8.7` ; il n'y a pas de build personnalisé) en tant que service Cloud Run v2 (gen2) écoutant sur le port 80, adossé à une base de données MySQL 8.0 sur Cloud SQL accessible via l'IP privée de l'instance. L'image est récupérée depuis Docker Hub telle quelle : la configuration de l'application Snipe-IT n'active pas la mise en miroir des images, de sorte que le socle ne la copie jamais dans Artifact Registry, même si `enable_image_mirroring` a pour valeur par défaut `true` (Lab 4). C'est un wrapper léger : les éléments spécifiques à Snipe-IT (l'image, le secret Laravel `APP_KEY`, un job `db-init` qui crée la base de données et l'utilisateur, un job `migrate` qui exécute `php artisan migrate --force` ensuite, un job `snipe-prepare` qui crée le premier administrateur, les noms d'environnement Laravel `DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE`, les paramètres Laravel `DB_CONNECTION=mysql`, `SESSION_DRIVER=database`, `CACHE_DRIVER=file`, `QUEUE_DRIVER=database` et `APP_URL` définis sur l'adresse `run.app` prédite du service) proviennent de la configuration partagée de l'application Snipe-IT, et tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de suivi des actifs de Snipe-IT. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, notamment en vous connectant en tant qu'administrateur créé par le déploiement. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Snipe-IT avec les valeurs par défaut, se connecter en tant qu'administrateur généré et trouver chaque ressource créée | 35–50 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Snipe-IT sous son propre compte de service afin qu'aucune autre application ne puisse lire son secret `APP_KEY` ou son mot de passe de base de données | 20–25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler le tag d'image Snipe-IT, renommer le nom d'affichage et découvrir quels champs Snipe-IT de ce groupe prennent effet | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, supprimer le démarrage à froid de Snipe-IT, comprendre pourquoi l'image n'est pas mise en miroir et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et ajouter la connexion Google en amont de la page de connexion Snipe-IT | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande, voir ce qu'elle contient et parcourir sa restauration | 20-30 min | Faible | Un dump à restaurer (réalisé dans le lab) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN en amont de Snipe-IT, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un montage GCS Fuse, et vérifier si un fichier importé survit à un redémarrage | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de l'application, y ajouter des alias de variables d'environnement et exécuter une rotation automatique des mots de passe de bout en bout | 30-40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Enchaîner votre propre job après les jobs `db-init` et `migrate` du module, et ajouter un job planifié qui vérifie `/health` | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Déplacer la sonde de vivacité de Snipe-IT vers `/health`, créer un test de disponibilité et une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Découvrir quelles variables Redis le module injecte par défaut, et pourquoi Snipe-IT ne les utilise pas telles qu'configurées | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Snipe-IT depuis la plateforme RAD, se connecter en tant qu'administrateur généré et localiser chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de
  service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la tâche
  1).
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

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `APP_URL`, `DB_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérifiez en relisant l'objet déployé.** Un apply vert prouve seulement que Terraform a terminé. Chaque étape *Verify* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'endpoint. Les tests de groupe sur le socle ont révélé plusieurs paramètres qui s'appliquent proprement et ne font rien ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Snipe-IT (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme crée les secrets du mot de passe de la base de données, `APP_KEY` et du mot de passe administrateur, puis exécute trois jobs Cloud Run ponctuels dans l'ordre : `db-init` (à partir de `mysql:8.0-debian` ; il crée la base de données MySQL et l'utilisateur, en effectuant jusqu'à trois tentatives, et échoue si le nouvel utilisateur ne parvient pas à se connecter), `migrate` (l'image Snipe-IT elle-même exécutant `php /var/www/html/artisan migrate --force`, afin que le schéma existe avant que la première révision ne serve du trafic) et `snipe-prepare` (la même image ; sur un nouveau site, il crée l'administrateur `admin`, de sorte que les pages de configuration ne soient jamais ouvertes aux visiteurs). Ensuite, il démarre le service à partir de `snipe/snipe-it:v8.8.7`. Au démarrage, le point d'entrée de l'image prépare également Laravel, notamment en générant et en appliquant une migration de table `sessions` que l'image n'embarque pas (le job `migrate`, qui contourne le point d'entrée, signale correctement qu'il n'y a rien à faire pour celle-ci). Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL domine ; cette étape est ignorée lorsque `Services_GCP` fournit déjà l'instance).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~snipeit" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   APP_URL=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; print(next(x.get('value','') for x in e if x['name']=='APP_URL'))")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "APP_URL: $APP_URL"; echo "DB secret: $DB_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

La configuration de référence avec les valeurs par défaut : 1 vCPU / 2 GiB, mise à l'échelle à zéro (`min_instance_count = 0`), une seule instance au maximum, facturation du processeur basée sur les requêtes, MySQL sur l'IP privée (`enable_cloudsql_volume =
false`), le partage NFS monté sur `/var/lib/snipeit` (`enable_nfs = true`), **Redis activé** (`enable_redis = true`, de sorte que `REDIS_HOST`/`REDIS_PORT`/`REDIS_URL` pointent vers la machine virtuelle NFS partagée — voir le lab 21 pour comprendre pourquoi Snipe-IT ne les utilise pas), une sonde de démarrage qui est un test TCP sur le port 80, une sonde de vivacité sur `/` (premier test après 300 s), et deux buckets : `gcs-$SERVICE-data` (provenant de `storage_buckets`) et `gcs-$SERVICE-snipeit-uploads` (ajouté par la configuration de Snipe-IT ; aucun montage par défaut).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service est actif :

   ```bash
   curl -s -w "\nHTTP %{http_code}\n" "$APP_URL/health"                          # expect HTTP 200
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$APP_URL/"      # expect 302
   ```

   `/health` est une route Snipe-IT non authentifiée ; sur le composant GKE jumeau, elle a répondu **200** tandis que `/` et `/login` ont répondu **302** sur une installation fraîche. La sonde de vivacité de ce module appelle `/` et non `/health` (le lab 14 la déplace). Un démarrage à froid après une mise à l'échelle à zéro peut prendre une minute ou plus ; effectuez une nouvelle tentative avant de poser un diagnostic.

2. Vérifiez les éléments transmis à Snipe-IT par le câblage de démarrage :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('APP_URL','APP_KEY','APP_ENV','DB_CONNECTION','DB_HOST','DB_PORT','DB_DATABASE','DB_USERNAME','DB_PASSWORD','SESSION_DRIVER','CACHE_DRIVER','REDIS_HOST')})"
   ```

   Attendu : `APP_ENV = production`, `DB_CONNECTION = mysql`, `DB_PORT = 3306`, `DB_HOST` = l'IP privée de Cloud SQL ; `DB_DATABASE` et `DB_USERNAME` sont les noms préfixés par le tenant créés par le socle (le nom du service avec des traits d'union remplacés par des underscores, et non `snipeit`) ; `APP_KEY` et `DB_PASSWORD` sont des références de secrets ; `SESSION_DRIVER = database`, `CACHE_DRIVER = file` ; `REDIS_HOST` = l'IP de la machine virtuelle NFS ; et `APP_URL` est `https://<service>-<project-number>.<region>.run.app`. Laravel génère tous les liens et redirections à partir de `APP_URL`, utilisez donc cet hôte. `status.url` peut afficher l'autre forme `run.app` du même service ; les deux permettent d'y accéder.

3. Connectez-vous. Le job `snipe-prepare` a déjà créé le premier administrateur, il n'y a donc pas d'assistant de configuration. Le nom d'utilisateur est **`admin`** et son e-mail est `admin_email` (valeur par défaut `admin@example.com`). Le mot de passe généré se trouve dans le secret `secret-<tenant><hash>-snipeit-admin-password` (sortie `admin_password_secret`) :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~snipeit-admin-password" --format="value(name.basename())" --limit=1)"; echo
   ```

   Ouvrez `$APP_URL` dans un navigateur et connectez-vous. Ajoutez ensuite un actif pour confirmer que les écritures parviennent bien à la base de données. Le secret ne contient que le premier mot de passe : si vous modifiez le mot de passe dans Snipe-IT, le secret n'est pas mis à jour. Un site configuré préalablement conserve son propre administrateur ; le job n'y modifie rien.

Ce que la configuration de référence a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
gcloud secrets list --project="$PROJECT" --filter="name~snipeit" --format="value(name.basename())"
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Attendez-vous aux jobs `db-init`, `migrate` et `snipe-prepare`, au job planifié `snipeit-daily` (ainsi qu'aux jobs de base de données et de sauvegarde du socle), au secret `APP_KEY` (`secret-<tenant><hash>-snipeit-app-key`), au secret du mot de passe administrateur (`secret-<tenant><hash>-snipeit-admin-password`) et au secret du mot de passe de la base de données, ainsi qu'aux deux buckets listés ci-dessus et au bucket de sauvegardes.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Snipe-IT avec son propre compte de service à moindre privilège au sein d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "erp" } # lowercase keys/values
dedicated_service_account_id = "snipeit-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: snipeit-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~snipeit-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-snipeit-uploads" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Snipe-IT still answers under the new identity (it started, so APP_KEY and the DB password resolved)
curl -s -o /dev/null -w "%{http_code}\n" "$APP_URL/health"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte l'ensemble des jobs ainsi que le service ; effectuez cette opération lors d'une période creuse. La supprimer ramène Snipe-IT sur le compte partagé.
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
| `application_name` | `"snipeit"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace (par exemple, « snipeit », « snipeit-prod »). |
| `display_name` | `"Snipe-IT"` | Yes | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme, la console Cloud Run et les tableaux de bord de surveillance (par exemple, « Snipe-IT », « Snipe-IT Production »). |
| `description` | see `variables.tf` | Yes | Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme (par exemple, « Gestion des actifs Snipe-IT sur Cloud Run »). Non affiché dans le formulaire : ce paramètre n'a aucun effet et n'est visible nulle part. |
| `application_version` | `"v8.8.7"` | Yes | Version de Snipe-IT à exécuter, sous la forme d'un tag exact de son image. « latest » correspond à la version testée « v8.8.7 », garantissant qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez les modifications. Un tag mobile tel que « v8-latest » suit chaque nouvelle release sans test préalable et n'est pas recommandé. |
| `php_memory_limit` | `"512M"` | Yes | Limite de mémoire PHP appliquée au conteneur Snipe-IT. À augmenter pour les sites utilisant de nombreux plugins ou disposant de bibliothèques multimédias volumineuses. Doit être spécifiée avec un suffixe d'unité (par exemple, « 512M », « 256M », « 1G »). |
| `upload_max_filesize` | `"64M"` | Yes | Taille maximale d'un fichier unique pouvant être téléchargé via l'application. Doit être égale ou inférieure à post_max_size (par exemple, « 64M », « 128M »). |
| `post_max_size` | `"64M"` | Oui | Taille maximale des données POST acceptées par PHP. Doit être supérieure ou égale à upload_max_filesize pour autoriser le téléchargement de fichiers volumineux. (ex. : '64M', '128M') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Snipe-IT (lab)"   # free text, safe to change any time
application_version = "<an exact tag>"    # a tag published for snipe/snipe-it on Docker Hub
```

Choisissez un tag existant sur la page `snipe/snipe-it` de Docker Hub ; le tag exact `v8.8.7` constitue la valeur par défaut. Un tag mobile tel que `v8-latest` change chaque fois qu'une nouvelle version v8 est publiée. L'utilisation d'un tag exact garantit la reproductibilité des déploiements ultérieurs.

**Rôle des champs spécifiques à Snipe-IT dans ce groupe :**

- `display_name` est transmis au socle en tant que nom d'affichage de l'application (tableaux de bord et interface utilisateur de la plateforme). Cette valeur est active.
- `application_version` est le tag de l'image du service (`snipe/snipe-it:<tag>`) ainsi que de l'image des jobs `migrate` et `snipe-prepare`, afin qu'ils exécutent toujours la même version.
- `description` est **inerte** sur cette variante. La configuration de l'application Snipe-IT l'accepte mais ne l'inclut jamais dans sa sortie, et ce wrapper ne le transmet pas au service ; la description du service Cloud Run n'est donc pas définie à partir de cette valeur.
- `php_memory_limit`, `upload_max_filesize` et `post_max_size` définissent les limites PHP du serveur web. Le conteneur les écrit dans un fichier de configuration PHP à chaque démarrage, de sorte qu'une modification prend effet avec la nouvelle révision. Un contrôle lors du plan rejette une valeur de `upload_max_filesize` supérieure à `post_max_size`.
- `admin_email` (valeur par défaut : `admin@example.com`) est l'adresse e-mail du premier administrateur. Elle n'est utilisée que lorsque le site est nouveau.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. L'image est préconstruite et n'est pas mise en miroir, de sorte qu'un changement de version ne lance aucun build : le service ainsi que les jobs `migrate` et `snipe-prepare` sont pointés vers le nouveau tag Docker Hub et une nouvelle révision est créée ; le nom d'affichage est mis à jour sur place. Rien n'est détruit. Le job `migrate` et le démarrage de l'image exécutent tous deux les migrations Laravel, ce qui permet à une version plus récente de Snipe-IT de migrer la base de données vers l'avant. Effectuez d'abord une sauvegarde (lab 7) — un retour arrière (rollback) de la révision n'annule pas une migration.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Montée de version et nouvelle révision vérifiées sur `App_CloudRun`* ; chemin de l'image préconstruite sur `Homepage_CloudRun` (exécution représentative du 18/11/2026). Aucun des deux n'a été réexécuté sur ce module, et l'exécution de Homepage a mis son image en miroir, ce que ce module ne fait pas.

```bash
# The image the revision runs — a docker.io reference, not Artifact Registry
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # snipe/snipe-it:<your tag>

# The migrate job follows the same tag
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~migrate" \
  --format="value(metadata.name,spec.template.spec.template.spec.containers[0].image)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Migration output on start-up
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep -i migrat
```

Connectez-vous ensuite : vos assets et vos utilisateurs sont toujours là, car ils résident dans Cloud SQL et non dans la révision. Le tag épinglé atteignant à la fois le service et le job est du code (`SnipeIT_Common/main.tf`) et n'a pas été exécuté sur ce module.

#### Pour aller plus loin {#explore-further-1}

- Définissez le tag mobile `application_version = "v8-latest"` et ré-appliquez après une nouvelle version : le tag est réutilisé, il est donc impossible de deviner ce qui s'exécute d'après le tag. Lisez plutôt le condensé (digest) (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`).
- Définissez `upload_max_filesize = "128M"` avec `post_max_size = "64M"` et lisez le rejet
  lors de l'apply.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; toute modification crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant orphelins ou en détruisant les anciens. Une nouvelle clé `APP_KEY` serait également générée, et les données chiffrées par Snipe-IT avec l'ancienne clé ne pourraient plus être lues.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Le passage à un tag plus ancien que celui qui a migré la base de données n'est pas pris en charge par Snipe-IT.

#### Rétablir {#revert-1}

Restaurez `display_name = "Snipe-IT"`. Laissez `application_version` sur le tag épinglé (recommandé). Rétablissez `v8.8.7` uniquement si le tag que vous avez choisi est plus ancien que celui-ci.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Snipe-IT, éliminer son démarrage à froid (cold start) et déployer en toute sécurité avec une division du trafic (traffic splitting).

**Vous allez :** augmenter le processeur/la mémoire · passer à un processeur toujours alloué et à une instance chaude · autoriser une
deuxième instance · étiqueter et répartir le trafic entre les révisions · voir quels champs d'exécution sont actifs.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` avec un processeur toujours alloué facture
une instance 24h/24 (environ 40 $ US supplémentaires par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer le conteneur de l'application Snipe-IT. Utile pour les déploiements progressifs ou les workflows privilégiant l'infrastructure. |
| `container_image_source` | `"prebuilt"` | **No** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer l'image officielle snipe/snipe-it directement depuis Docker Hub, ou 'custom' pour construire une image modifiée à partir du code source à l'aide de Cloud Build. La valeur par défaut est 'prebuilt' — Snipe-IT ne prend en charge que l'image officielle. (ex. : 'prebuilt' ou 'custom') |
| `container_image` | `""` | Yes | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image officielle snipe/snipe-it au tag application_version. Remplacez par l'URI d'une image personnalisée uniquement si vous construisez la vôtre. (ex. : 'snipe/snipe-it:v8-latest', 'us-docker.pkg.dev/my-project/my-repo/snipe-it:v8.6.3') |
| `cpu_limit` | `"1000m"` | Yes | Limite de processeur allouée à chaque instance de conteneur. Exprimée en millicores (ex. : '1000m' = 1 vCPU). Snipe-IT avec MySQL requiert un minimum de 1 vCPU ; augmentez cette valeur pour les sites à fort trafic ou ceux effectuant un traitement lourd de plugins. (ex. : '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Exprimée en Mi ou Gi. Snipe-IT (PHP 8.x) requiert un minimum de 512Mi ; 2Gi est recommandé pour les sites de production dotés de plugins de mise en cache et de grandes bibliothèques de médias. (ex. : '2Gi', '4Gi') |
| `min_instance_count` | `0` | Yes | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité en permanence. Définissez sur 1 pour garantir que Snipe-IT est toujours disponible sans délai de démarrage à froid. Définissez sur 0 pour activer la réduction à zéro (scale-to-zero) afin de réaliser des économies dans les environnements hors production. (ex. : 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Pour Snipe-IT, limitez à 1 à moins que l'affinité de session (session affinity) et le stockage NFS partagé ne soient explicitement configurés pour prendre en charge les déploiements multi-instances. (ex. : 1) |
| `container_port` | `80` | Yes | Port TCP sur lequel l'application Snipe-IT écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Snipe-IT s'exécute sur Apache, dont le port par défaut est le 80. (ex. : 80) |
| `container_resources` | `null` | Yes | Limites structurées des ressources CPU et mémoire pour le conteneur. Lorsqu'il est défini, ce paramètre prévaut sur cpu_limit et memory_limit. Utile pour spécifier des requêtes de ressources en plus des limites afin d'obtenir un placement plus précis. Laissez à null pour utiliser directement cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "2Gi" }. |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté lors du plan. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes que Cloud Run autorise pour l'exécution d'une requête avant de renvoyer un délai d'expiration (timeout) 504. Augmentez cette valeur pour les opérations de longue durée telles que les imports massifs CSV ou les mises à jour groupées de ressources. Plage valide : 0–3600. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run sous forme de volume exposant un socket de domaine Unix (au chemin cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL MySQL. Requis lorsque Snipe-IT se connecte à Cloud SQL via un chemin de socket. Ne désactivez cette option qu'en cas de connexion via TCP avec une adresse IP directe. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration avancée de Cloud Run non exposée en tant d'attribut Terraform de premier niveau. (par ex. &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource de service Cloud Run. S'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts par service ou le regroupement opérationnel (par ex., &#123; category = "production", tier = "cms" }). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix de Cloud SQL Auth Proxy est monté. La configuration de la base de données de l'application doit référencer ce chemin lors de l'utilisation de connexions par socket. Utilisé uniquement lorsque enable_cloudsql_volume est à true (ex. : '/cloudsql'). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (valeur par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 en clair lorsque l'application le prend en charge (ex. : 'http1' ou 'h2c'). |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages dans les environnements de production. Désactivez uniquement si l'image est déjà disponible dans un registre privé. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour des déploiements canari (canary) ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la révision la plus récente. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster page renders, imports and reports
memory_limit         = "2Gi"     # the default; raise to 4Gi for large imports
min_instance_count   = 1         # no cold start
max_instance_count   = 1         # keep 1: see Watch out for
timeout_seconds      = 600       # long CSV imports and report exports
service_labels       = { tier = "itam" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

`cpu_always_allocated` a pour valeur par défaut `false` (CPU basé sur les requêtes). C'est logique : le travail quotidien de Snipe-IT (e-mails d'alerte, nettoyage, sauvegarde dominicale) ne s'exécute pas dans le service, mais dans un petit job Cloud Run, `snipeit-daily`, selon le planning `scheduler_schedule` (par défaut `5 0 * * *`). Définir `scheduler_schedule = ""` supprime le job et redonne au site son propre minuteur, qui ne fonctionne que tant qu'une instance est active.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'true'` (basé sur les requêtes), `timeoutSeconds: 600`, ainsi que votre libellé et votre annotation. Confirmez ensuite qu'une instance reste active (warm) : attendez 20 minutes sans trafic et chronométrez une requête — elle doit répondre rapidement au lieu de subir un démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$APP_URL/health"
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

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées qui ne totalisent pas 100, ou une entrée REVISION sans `revision`, font échouer le plan. L'URL d'un tag n'est pas `APP_URL`, les redirections de Snipe-IT vous renvoient donc vers l'hôte principal.
- **La mise en miroir des images est désactivée, quoi qu'en dise `enable_image_mirroring`.** Le socle effectue une mise en miroir uniquement lorsque cette variable *et* la configuration de l'application le demandent, et la configuration de Snipe-IT ne le demande jamais. Chaque nouvelle révision extrait donc `snipe/snipe-it` depuis Docker Hub, et aucune copie n'atterrit dans Artifact Registry :

  ```bash
  gcloud artifacts docker images list "$REGION-docker.pkg.dev/$PROJECT" --include-tags 2>/dev/null | grep -i snipe \
    || echo "no Snipe-IT image in Artifact Registry"
  ```

  Cette valeur est lue depuis le code (`App_CloudRun/modules.tf`) ; elle n'a pas été mesurée sur ce module.
- **Votre propre image.** `container_image` remplace l'image Docker Hub (n'importe quel registre depuis lequel le compte de service peut effectuer une extraction). `container_image_source = "custom"` ne lance **pas** de build ici : la configuration de Snipe-IT désactive le build, le service continue donc d'exécuter l'image préconstruite (*code only*).
- **Démarrage à froid.** Avec `min_instance_count = 0`, attendez 20 minutes, puis chronométrez `/health` : la première requête paie le démarrage du conteneur et le chargement de Laravel. La sonde de vivacité (TCP sur le port 80, délai de 30 s, 20 × 15 s) lui laisse environ 5 minutes.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` doit rester supérieur ou égal à 512Mi : gen2 Cloud Run refuse en dessous. La valeur par défaut de 2Gi est confortable pour Snipe-IT.
- `container_port` doit rester à 80 — l'Apache de l'image Snipe-IT y écoute.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du lab 14 pertinent.
- **Conservez `max_instance_count = 1`.** Les sessions sont dans la base de données (`SESSION_DRIVER=database`), mais le cache se trouve dans des fichiers sur chaque instance (`CACHE_DRIVER=file`), et `enable_redis` (Lab 21) ne le fait pas basculer sur Redis, de sorte qu'une deuxième instance conserverait un cache séparé. L'exécution de deux instances n'a pas été testée sur ce module.
- `container_resources`, lorsqu'il est défini, remplace entièrement `cpu_limit` et `memory_limit`.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "2Gi"
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (revert) crée une révision supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Snipe-IT et exiger une
> connexion Google avant qu'quiconque ne voie la page de connexion de Snipe-IT.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé au dernier choix lorsque Cloud Armor/CDN est activé (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application Snipe-IT. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge requis. Utile pour restreindre l'accès administrateur aux seuls utilisateurs autorisés. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. |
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
curl -s "$APP_URL/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/health` renvoie 200. *Vérifié sur `App_CloudRun` ; non réexécuté sur Snipe-IT.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Snipe-IT.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` montre
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant qu'aucun changement ne soit effectué. C'est délibéré : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Snipe-IT inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Snipe-IT (SMTP, connexion OIDC ou LDAP, webhooks) via Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne (ingress) ; page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; page 404 de Snipe-IT = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une connexion en amont de Snipe-IT ; Snipe-IT exige toujours sa propre authentification en aval.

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
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte brut injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration non sensible de Snipe-IT, telle que les paramètres MAIL_* ou les feature flags. Pour les valeurs sensibles telles que les mots de passe de bases de données ou les clés d'authentification, utilisez plutôt secret_environment_variables. (par exemple, &#123; WORDPRESS_DEBUG = "false", WP_MEMORY_LIMIT = "512M" }) |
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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence secrète y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non réexécuté sur Snipe-IT.*

Snipe-IT, comme toute application Laravel, lit ses paramètres optionnels à partir de variables d'environnement (par exemple les paramètres SMTP `MAIL_*`), ce groupe est donc la façon de configurer les e-mails sortants ; placez le mot de passe SMTP dans `secret_environment_variables`, ou laissez ce groupe le gérer pour vous. Ne définissez pas `DB_*`, `APP_KEY` ou `APP_URL` ici ; le module et le socle les fournissent déjà.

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

> **Objectif :** planifier les sauvegardes de la base de données de Snipe-IT, en effectuer une à la demande, voir ce que
> contient une sauvegarde et savoir comment en restaurer une.

**Vous allez :** modifier le planning de sauvegarde et la rétention · exécuter une sauvegarde à la demande et ouvrir
l'archive · parcourir (ou exécuter) une restauration.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** une
restauration nécessite un fichier préparé (staged) dans `gs://gcs-$SERVICE-backups/`. Snipe-IT ne fournit pas de dump de validation,
l'étape de restauration utilise donc une sauvegarde effectuée dans ce lab, et elle **restaure par-dessus la base de
données active**.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données et de NFS s'exécute. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Exécute `$SERVICE-backup-import` pendant l'apply pour restaurer `backup_file`. Avec `database_type = "NONE"`, il exécute `$SERVICE-files-import` à la place, ce qui restaure les fichiers d'un site disposant d'un dossier sur le disque partagé ou d'un bucket propre, et est rejeté lors du plan lorsque le site ne possède ni l'un ni l'autre. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' pour importer depuis un identifiant de fichier Google Drive. GCS est recommandé en production pour de meilleures sécurité et performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension du fichier (GCS uniquement). Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true (par ex., 'sql', 'gz', 'tar', 'auto') |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

**`backup_uri` ne fait rien.** Ce module déclare également une variable `backup_uri` masquée (groupe 0) demandant une URI `gs://` complète. Ce wrapper ne la transmet pas, sa valeur n'est donc jamais utilisée ; l'import ne lit que `backup_file`, un chemin au sein du bucket de sauvegardes du module.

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
gcloud storage cp "$LATEST" ./snipeit-backup.tar.gz
tar -tzf snipeit-backup.tar.gz | head -20
```

*Vérifié sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md), lab 7), qui exécute le même job d'export sur le même chemin Cloud SQL pour MySQL et, tout comme Snipe-IT, dispose de NFS activé.* Là-bas, l'export consistait en un `.tar.gz` contenant `database.sql` (un dump MySQL des tables de l'application) et `nfs_files/`, une copie du partage NFS. Pour Snipe-IT, `database.sql` contient les actifs, les licences, les utilisateurs, l'historique des attributions et les paramètres ; le fait que `nfs_files/` contienne les fichiers importés de Snipe-IT (images d'actifs, pièces jointes) dépend de l'endroit où l'image les écrit, ce qui n'a pas été vérifié sur ce module (voir le lab 11).

**Restauration (optionnelle, déploiements de lab uniquement).** Copiez le nom de fichier de l'archive (la partie après
`backups/`) et effectuez une deuxième mise à jour :

```hcl
enable_backup_import = true                          # restore once during this apply
backup_source        = "gcs"
backup_file          = "backups/<archive-name>.tar.gz"
backup_format        = "tar.gz"
```

Pour restaurer uniquement la base de données, préparez plutôt un fichier `.sql` standard et définissez `backup_format = "sql"`. La restauration n'a pas été exécutée sur Snipe-IT ni sur la référence MySQL — considérez cela comme du *code uniquement*.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Déplacer une instance : uploadez un `mysqldump` d'un autre Snipe-IT vers `gs://gcs-$SERVICE-backups/` et restaurez-le comme décrit ci-dessus. Les valeurs chiffrées par cette instance avec sa propre `APP_KEY` ne peuvent pas être lues avec la clé de ce déploiement. Pour reporter l'autre clé, définissez `restore_data_keys = { APP_KEY = "..." }` lors du **premier** déploiement du nouveau site ; sur un site existant, cela ne change rien. Cela n'a pas été exécuté pour ce guide. Le job `migrate` et l'image font migrer un ancien schéma lors du apply et du démarrage suivants.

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

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub constitue une configuration externe et ne fait pas partie de cet enregistrement.*

Snipe-IT étant préconstruit, un déclencheur CI/CD n'a de sens que si vous maintenez votre propre référentiel d'images Snipe-IT ; avec l'image par défaut, il n'y a rien à build.

#### Pour aller plus loin {#explore-further-6}

- **Filet de sécurité.** Soumettre `enable_cicd_trigger` sans `enable_cloud_deploy = true` provoque l'échec de la phase de plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services d'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Le mode d'évaluation est fixé à la valeur par défaut du socle, `ALWAYS_ALLOW` : ce wrapper déclare `binauthz_evaluation_mode` (masqué, groupe 0) mais ne la transmet pas, vous ne pouvez donc pas passer à `REQUIRE_ATTESTATION` depuis ce module.
- Cloud Deploy constitue un **second chemin de code** : chaque palier possède son propre service, sa propre base de données et ses propres jobs. Snipe-IT exploite deux de ses particularités connues : il renomme les bases de données par alias (`DB_DATABASE`/`DB_USERNAME`), ce que la réécriture de palier doit gérer par valeur, et son job `migrate` est un job `command`/`args` standard ; par conséquent, sur un palier, il applique les migrations livrées mais pas la migration `sessions` que l'image génère au démarrage — le palier se met à jour lorsque sa propre révision démarre. L'image n'est toujours pas mise en miroir sur ce chemin. Rien de tout cela n'a été exécuté sur ce module.
- La référence Docker Hub `snipe/snipe-it` n'a pas de domaine de registre ; le socle en ajoute un après avoir résolu le condensé (digest), avant la signature. Binary Authorization sur une image Docker Hub n'a pas été testé sur ce module.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de Snipe-IT dans le cadre d'un déploiement.

**Vous allez :** stocker deux scripts MySQL interdépendants dans un bucket · les exécuter via le
job du module · prouver qu'ils se sont exécutés dans l'ordre, en tant qu'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les
scripts. Ce lab utilise le propre bucket de sauvegardes du module, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés provenant d'un bucket GCS sur la base de données de l'application après le provisionnement. Utile pour les migrations de base de données de Snipe-IT, la création de tables personnalisées ou le chargement de données initiales. Configurez le bucket source et le chemin à l'aide de custom_sql_scripts_bucket et custom_sql_scripts_path. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur de base de données root au lieu de l'utilisateur de la base de données de l'application. À n'activer que lorsque les scripts nécessitent des privilèges élevés tels que la création d'utilisateurs, l'installation de plugins ou la modification du schéma système MySQL. Utilisé uniquement lorsque enable_custom_sql_scripts est true. |
| `nfs_instance_name` | `""` | **Non** | Cible une VM NFS spécifique au lieu de l'auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** se trouvent également dans ce groupe sur Snipe-IT. Ils permettent de choisir le serveur NFS derrière `enable_nfs` : une machine virtuelle existante par son nom, ou le nom de base pour celle que ce déploiement crée lorsqu'aucune n'est trouvée. Laissez ces deux paramètres sur leur valeur par défaut sur un socle `Services_GCP`, qui fournit le serveur.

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

Attendez-vous à `Found 2 SQL script(s)`, `Executing scripts as application user: …`, puis `01-create.sql` avant `02-insert.sql`, chacun étant suivi de `✓ Script … executed successfully`. *Vérifié sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md), lab 9) ; non réexécuté sur Snipe-IT.* Pour voir la ligne, ouvrez **Cloud SQL Studio** sur `$SQL_INSTANCE`, connectez-vous à la base de données Snipe-IT avec le `DB_USERNAME` de la tâche 2 et le mot de passe indiqué dans `$DB_SECRET`, puis exécutez `SELECT * FROM lab_order;`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-user.sql` avec `CREATE USER IF NOT EXISTS 'labreader'@'%' IDENTIFIED BY '<pw>';` et
  exécutez-le avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe
  vide n'exécuterait silencieusement rien).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute. Écrivez des scripts
  idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables propres de Snipe-IT directement en SQL ; Snipe-IT met en cache les paramètres et les autorisations, et les migrations Laravel s'attendent à trouver son schéma. Utilisez les pages d'administration de l'application ou ses outils d'importation.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket et le chemin ; faites un apply. Supprimez les
fichiers mis en place avec `gcloud storage rm "gs://gcs-$SERVICE-backups/sql/**"`. La table `lab_order` reste dans
la base de données ; supprimez-la depuis Cloud SQL Studio si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Snipe-IT derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'applications web (WAF), d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui déploie l'équilibreur de charge et redirige le trafic entrant) · accéder à Snipe-IT sur un nom d'hôte `nip.io` automatique · prouver que les sondes d'attaques XSS et d'injection SQL sont bloquées · activer le CDN.
**Durée :** 30–45 min (le provisionnement du certificat prend la plus grande part) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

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

# Snipe-IT through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Résultat attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le taux, et les deux URLs de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Snipe-IT.*

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `assets.<your-domain>` pointant vers `LB_IP`, puis configurez `application_domains = ["assets.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/login" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/favicon.ico" | grep -i -E "age|cache"`
  lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- **Snipe-IT construit chaque lien à partir de `APP_URL`.** Lorsque l'équilibreur de charge est activé, la plateforme le définit sur le nom d'hôte de l'équilibreur de charge (votre première entrée `application_domains` ou l'hôte `nip.io`), car l'adresse `run.app` est fermée. *Code uniquement* : non exécuté sur Snipe-IT.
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

> **Objectif :** ajouter des buckets et des montages GCS FUSE, et vérifier si les images et pièces jointes importées dans Snipe-IT survivent réellement à un redémarrage.

**Vous allez :** ajouter un bucket et un montage GCS Fuse · relire le montage NFS · effectuer un test d'écriture, de redémarrage et de lecture sur un fichier importé.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **No** | Liste de buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au projet et au nom de l'application), une classe de stockage, le versionnement, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est true. Exemple : [&#123; name_suffix = "uploads", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. Requis pour que Snipe-IT conserve les images d'actifs, signatures, codes-barres et autres fichiers importés lors des redémarrages de conteneurs. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/var/lib/snipeit"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Snipe-IT conserve les imports et les données d'exécution sous /var/lib/snipeit. Utilisé uniquement lorsque enable_nfs est à true. (ex. : '/var/lib/snipeit') |
| `gcs_volumes` | `[]` | **No** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "wp-uploads", bucket_name = "my-wp-uploads", mount_path = "/var/www/html/wp-content/uploads", readonly = false }]. |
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

`storage_buckets` remplace la liste du module, veuillez donc réénumérer `data`. Le
bucket `snipeit-uploads` provient de la configuration de Snipe-IT, et non de cette liste, et reste
celui défini ici.

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect gcs-$SERVICE-media at /mnt/gcs-media and the NFS volume at /var/lib/snipeit
```

*Création du bucket et montages GCS Fuse vérifiés le `Odoo_CloudRun` ; non réexécutés sur Snipe-IT.*

**Test d'écriture, de redémarrage et de lecture sur un fichier importé — non encore vérifié sur ce module.** Le module monte
le partage NFS sur `/var/lib/snipeit` et son texte de formulaire indique que Snipe-IT y conserve ses imports. Aucun
test n'a vérifié que l'application écrit réellement les fichiers importés dans ce chemin plutôt que sur
son propre disque, veuillez donc exécuter ce test avant de vous y fier :

1. Ouvrez un actif, importez-y une image ou un fichier joint, puis enregistrez.
2. Forcez une nouvelle révision (la mise à l'échelle à zéro a le même effet) :

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   ```

3. Rechargez l'actif. Si l'image ou le fichier est rompu, l'import résidait sur le propre disque du conteneur
   et a été perdu avec l'ancienne révision ; la ligne de la base de données a survécu, ce qui explique pourquoi l'actif affiche un
   lien rompu plutôt qu'une erreur. Vous pouvez également lister le partage avec un job du Lab 13 qui exécute
   `ls -R /var/lib/snipeit` avec `mount_nfs = true`. (La **Mise à jour** suivante supprime `LAB_RESTART` ; cela est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- Lisez le côté base de données du même test : l'historique de l'actif est intact après le redémarrage,
  car il réside dans Cloud SQL.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket ainsi que son contenu (`force_destroy` vaut true par défaut).
- Le texte de formulaire de `enable_nfs` décrit une instance Cloud Filestore. Sur un socle `Services_GCP`,
  le partage est la VM NFS partagée, qui héberge également le Redis vers lequel pointe `enable_redis` (activé
  par défaut) ; ce que Snipe-IT conserve sur le partage correspond à ce que le test ci-dessus montre.
- `execution_environment = "gen1"` avec NFS ou GCS Fuse est rejeté lors du plan (Lab 4).

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et retire le montage supplémentaire.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité MySQL de Snipe-IT, l'exposer sous des noms supplémentaires et faire pivoter son
> mot de passe automatiquement — et observer le comportement d'un Snipe-IT en cours d'exécution lors de cette opération.

**Vous allez :** identifier les variables qui nomment réellement la base de données · ajouter des alias de variables d'environnement · activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Snipe-IT utilise MySQL. Utilisez 'MYSQL' ou 'MYSQL_8_0' pour des déploiements à version épinglée, ou 'NONE' pour ignorer le provisionnement de la base de données. |
| `db_name` | `"snipeit"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL MySQL. Injecté dans Snipe-IT en tant que variable d'environnement DB_DATABASE. (ex. : 'snipeit', 'snipeit_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"snipeit"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application Snipe-IT. Injecté dans l'application en tant que variable d'environnement DB_USERNAME. (ex. : 'snipeit', 'snipeit_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). La modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir la section *Points de vigilance*. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour prendre en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte. (ex. : 90) |

**`db_name` et `db_user` ne nomment rien.** Leur texte de formulaire indique qu'ils sont injectés dans
Snipe-IT en tant que `DB_DATABASE` et `DB_USERNAME` ; ils ne le sont pas. Le socle crée toujours la base de
données MySQL et l'utilisateur sous des noms préfixés par le tenant dérivés du nom du service (les tirets deviennent
des underscores) et les injecte sous les noms Laravel `DB_DATABASE`, `DB_USERNAME` et
`DB_PASSWORD`, ce que ce wrapper corrige. Laissez les deux sur leurs valeurs par défaut. (La même chose a été démontrée en direct sur
WordPress, dont les `db_name`/`db_user` sont câblés de manière identique.)

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
db_host_env_var_name           = "MYAPP_DB_HOST"
db_port_env_var_name           = "MYAPP_DB_PORT"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

Seuls les alias d'hôte et de port sont transmis. Le wrapper déclare également des variables cachées (groupe 0)
`db_user_env_var_name`, `db_name_env_var_name` et `db_password_env_var_name`, mais les ignore :
ces trois noms sont fixés aux noms Laravel de Snipe-IT (`DB_USERNAME`, `DB_DATABASE`,
`DB_PASSWORD`) dans le wrapper lui-même.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute les alias (une nouvelle révision) ainsi que le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service de rotation dédié (environ 4 minutes).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# The database and user the foundation really created
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep -v _schema
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"

# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "DB_HOST|DB_PORT|MYAPP_"
```

Attendez-vous à une base de données et un utilisateur nommés d'après le service, et à un `MYAPP_DB_HOST` égal à `DB_HOST` : avec
`enable_cloudsql_volume = false` (la valeur par défaut de ce module), les deux portent l'IP privée, car
Snipe-IT communique avec MySQL via TCP.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -w "\nHTTP %{http_code}\n" "$APP_URL/health"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version `ENABLED` accompagnée de la précédente
`DISABLED`. *Vérifié sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md), Lab 12), et sur
`Odoo_CloudRun` pour PostgreSQL ; non réexécuté
sur Snipe-IT.* Sur WordPress, le rotateur a redémarré le service sur le nouveau mot de passe (une
ligne `Step 4b: Rolling a new revision`) et le site est revenu après environ 36 secondes. Snipe-IT
lit également `DB_PASSWORD` au démarrage, attendez-vous donc au même comportement : s'il n'y a pas de ligne `Step 4b`, forcez vous-même
une nouvelle révision avec
`gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --update-env-vars=ROTATION_CHECK="$(date +%s)"`,
puis vérifiez `/health` et connectez-vous.

#### Pour aller plus loin {#explore-further-10}

- Vérifiez qu'aucun autre élément n'utilise l'ancien mot de passe : `gcloud sql users list` indique un seul utilisateur pour le service, et l'ancienne version du secret reste `DISABLED` (conservée pour un retour arrière, non utilisée).
- Un échec de reconnexion apparaît sous forme d'erreurs de base de données dans les journaux du service (Tâche 4) dès qu'une page
  interrogeant la base de données est demandée.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** Snipe-IT ne prend en charge que MySQL ; `POSTGRES` ou `NONE` l'empêche
  de démarrer.
- **La rotation ne touche jamais `APP_KEY`.** Ne faites pas pivoter ce secret manuellement : Snipe-IT chiffre
  certaines valeurs stockées avec celui-ci.

#### Rétablir {#revert-10}

Remettez les deux champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis
faites un apply. Le job de rotation, le répartiteur (dispatcher), le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve
le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents autour de Snipe-IT, à côté des propres jobs
> `db-init`, `migrate` et `snipe-prepare` du module.

**Vous allez :** enchaîner un job après les jobs d'init du module · ajouter un job planifié
qui vérifie `/health` de Snipe-IT · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste de jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les utilisations courantes incluent la configuration de la base de données Snipe-IT et la configuration initiale. Chaque job s'exécute séquentiellement dans l'ordre indiqué sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "db-init", image = "mysql:8.0", command = ["/bin/sh"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Oui | Liste des tâches récurrentes planifiées déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le planning au format cron, les limites de ressources et les montages de volumes NFS ou GCS facultatifs. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "db-backup", schedule = "0 2 * * *", image = "mysql:8.0", command = ["/bin/sh"] }]. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after migrate; mount_nfs mounts the share at nfs_mount_path
    name = "lab-marker", description = "Write a marker to the NFS share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["migrate"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u > /var/lib/snipeit/lab-marker.txt && echo 'lab init job ran' && cat /var/lib/snipeit/lab-marker.txt"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "health-check", schedule = "*/30 * * * *", image = "curlimages/curl:8.10.1"
  # a literal URL ($APP_URL): Cloud Run does not expand $(VAR); -f makes an HTTP error fail the job
  args = ["-fsS", "<your-app-url>/health"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-health-check` ainsi que le déclencheur du planificateur (scheduler), et exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init migrate snipe-prepare lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute: the latest execution succeeded (curl -f fails the job on any HTTP error)
gcloud run jobs executions list --job="$SERVICE-health-check" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.failedCount)"
```

Attendu : les quatre jobs d'init ont réussi ; `migrate` s'est exécuté après `db-init`, et `snipe-prepare` et `lab-marker` après `migrate` ; le planificateur est `ENABLED`
avec votre expression cron ; et l'exécution manuelle a réussi. *Vérifié sur `Odoo_CloudRun` et sur WordPress (voir le [lab WordPress](Wordpress_CloudRun.md), Lab 13) ;
non réexécuté sur Snipe-IT.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Une requête vers `/health` constitue du trafic entrant : un cron plus fréquent qu'environ toutes les 15 minutes
  maintient chaud un service à mise à l'échelle à zéro (scale-to-zero) et le facture comme si `min_instance_count = 1`.

#### Points de vigilance {#watch-out-for-11}

- Les propres jobs du module s'exécutent toujours ; votre liste leur est ajoutée, vous n'avez donc pas à les répertorier. L'un de vos jobs
  nommé `db-init`, `migrate` ou `snipe-prepare` **remplace** celui intégré, utilisez donc d'autres noms.
- `script_path`, si vous l'utilisez, est relatif au répertoire du module.
- Les jobs d'init contournent le point d'entrée (entrypoint) de l'image ; ce sont des conteneurs simples avec votre commande. C'est
  pourquoi `migrate` applique les migrations fournies mais pas la migration `sessions` que le point d'entrée
  de l'image génère au démarrage ; le service crée celle-ci lorsqu'il démarre.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Les propres jobs du module demeurent ; vos jobs et le déclencheur sont supprimés. Le fichier
marqueur reste sur le partage ; il pèse quelques octets.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Snipe-IT à son temps de démarrage, obtenir un test de disponibilité (uptime check) qui vous alerte,
> et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter les sondes en direct et déplacer la sonde de vivacité vers `/health` · créer un test de
disponibilité sur `/health` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active (always-on) est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run, qui détermine quand le conteneur Snipe-IT est prêt à recevoir du trafic après son démarrage. Cloud Run n'acheminera pas de requêtes vers l'instance tant que cette sonde n'aura pas réussi. Snipe-IT nécessite un failure_threshold généreux en raison de la configuration de la connexion à la base de données au premier démarrage. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run, qui vérifie périodiquement si le conteneur Snipe-IT en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Utilise le chemin racine de l'application comme point de terminaison de contrôle de santé pour confirmer que l'application et la connexion à la base de données fonctionnent. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité (uptime check) Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application Snipe-IT depuis plusieurs emplacements mondiaux. Déclenche une alerte si le point de terminaison devient inaccessible. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "snipeit-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 120, failure_threshold = 3
}
```

Les sondes que ce module applique réellement sont `startup_probe` (TCP sur le port 80) et
`liveness_probe` (par défaut HTTP `/`, première vérification après 300 s). `/` n'est pas un point de terminaison de santé :
Snipe-IT y répond par une redirection **302** vers la page de connexion (302 mesurée sur le composant GKE homologue), et l'affirmation de la description de la variable selon laquelle cela confirme
que la connexion à la base de données n'est prise en charge par rien dans le code. `/health` a répondu **200**
là-bas. Le test de disponibilité utilise également `/` par défaut. `startup_probe_config` et `health_check_config`
sont déclarés mais ne sont pas lus ici.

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

Attendu : la sonde de vivacité affiche `path: /health` et `periodSeconds: 120` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/health` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si
le Lab 10 est appliqué) ; une règle `$SERVICE-snipeit-request-volume`. *Tests de disponibilité et règles d'alerte
vérifiés sur `Odoo_CloudRun` ; non
réexécutés sur Snipe-IT. `/health` renvoyant 200 provient de l'enregistrement `SnipeIT_GKE` ; la modification de la sonde
elle-même n'a pas été exécutée sur ce module.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Ne raccourcissez pas trop `initial_delay_seconds` de la sonde de vivacité en dessous de 300 sur une
  base de données neuve : l'image prépare Laravel et effectue les migrations au démarrage, et une sonde qui échoue pendant ce processus
  redémarre le conteneur en cours de route.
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

> **Objectif :** voir exactement ce que le module indique à Snipe-IT concernant Redis par défaut, comment la définition d'un mot de passe modifie ce comportement, et pourquoi Snipe-IT n'utilise rien de tout cela tel que configuré.

**Ce que vous allez faire :** lire les variables Redis injectées · changer le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis comme backend de cache et de session pour Snipe-IT. Lorsque cette valeur est vraie (true), configurez redis_host et redis_port pour pointer vers votre instance Redis. Recommandé pour les déploiements de production de Snipe-IT afin de réduire la charge sur la base de données. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par l'application pour la mise en cache. Obligatoire lorsque enable_redis vaut true. Laissez vide pour utiliser la configuration Redis par défaut. Remplacez par un hôte Redis externe tel qu'une instance Memorystore. (p. ex. '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis écoute. Doit correspondre au port configuré sur l'instance Redis. L'application l'utilise pour les opérations de cache. (p. ex. '6379') |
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
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` (cette adresse avec le numéro de base de données de ce site ; une référence secrète lorsque le Redis du tenant a un mot de passe) |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.
- **Sur Snipe-IT, `enable_redis` (activé par défaut) ne modifie en rien le comportement de l'application.** La configuration de Snipe-IT épingle `CACHE_DRIVER = file` et `SESSION_DRIVER = database` (ainsi que `QUEUE_DRIVER = database`), de sorte que Laravel n'ouvre jamais de connexion Redis, quel que soit le nombre de variables `REDIS_*` présentes. Le texte du formulaire `enable_redis` ("cache et session backend... réduisent la charge de la base de données") ne correspond pas à ce que fait le code. Pour réellement utiliser Redis, vous devez surcharger ces drivers vous-même (Lab 6), par exemple `environment_variables = { CACHE_DRIVER = "redis" }` — vos valeurs sont fusionnées après celles du module, elles ont donc la priorité. Laravel lit le mot de passe depuis `REDIS_PASSWORD` et non depuis le `REDIS_AUTH` injecté par ce groupe ; par conséquent, un serveur Redis protégé par mot de passe nécessiterait également ce nom. *Code uniquement* : ne s'exécute sur aucun module.
- Désactiver `enable_redis` est sans danger pour Snipe-IT et supprime trois variables inutilisées ; cela ne supprime pas le partage NFS, contrôlé par `enable_nfs`.

*Les variables injectées ont été vérifiées sur `App_CloudRun` ; non réexécutées sur Snipe-IT.*

#### Rétablir {#revert-13}

```hcl
enable_redis = true      # the module default
redis_port   = "6379"
redis_auth   = ""
```

Le secret d'authentification est supprimé et `REDIS_URL` revient.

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

*La journalisation d'audit et le chemin d'évitement de VPC-SC ont été vérifiés sur `App_CloudRun` ; non réexécutés sur Snipe-IT.*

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

3. **Mettez à jour la version de l'application** en modifiant la saisie de la version via **Update** (Mettre à jour) sur la page de détails du déploiement ; le service ainsi que les jobs `migrate` et `snipe-prepare` sont pointés vers le nouveau tag `snipe/snipe-it` (rien n'est buildé ou mis en miroir) et une nouvelle révision est déployée. Voir le Lab 3.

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
- **200 mais l'application est cassée :** une page de connexion qui s'affiche sans style signifie que ses URL de feuilles de style et de scripts pointent vers un hôte que le navigateur ne peut pas atteindre — vérifiez `APP_URL` (tâche 2) par rapport à l'adresse que vous utilisez (Lab 10).
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Snipe-IT journalise la connexion échouée en tant qu'erreur Laravel `SQLSTATE`.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Un job personnalisé portant le nom d'un job intégré le remplace (Lab 13). Si `snipe-prepare` a échoué, le site n'a pas d'administrateur et ne démarre pas ; son journal indique la raison.
- **L'application a perdu son URL Redis :** le paramétrage de `redis_auth` supprime `REDIS_URL` (Lab 21).
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/health` (Lab 14). Aucun test de disponibilité : le service passe à l'échelle à zéro (scales to zero).
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les Cloud Run Jobs (il n'y a pas d'images Artifact Registry pour ce module : l'image est tirée de Docker Hub). Les ressources possédées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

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

### Notes spécifiques à Snipe-IT pour les tâches 3 à 6 {#snipe-it-specific-notes-for-tasks-36}

- **Mise à niveau de Snipe-IT.** Définissez `application_version` sur un tag exact `snipe/snipe-it` (Lab 3). Le job `migrate` exécute les migrations de la nouvelle version lors de l'apply et l'image migre à nouveau au démarrage. Effectuez d'abord une sauvegarde (Lab 7) : une migration ne peut pas être annulée par un retour arrière (rollback) de la révision.
- **Ne jamais faire pivoter `APP_KEY`.** Il est généré une seule fois (`secret-<tenant><hash>-snipeit-app-key`, dans le formulaire Laravel `base64:`) et Snipe-IT chiffre certaines valeurs stockées avec ; une nouvelle clé les rendrait illisibles. La rotation des mots de passe (Lab 12) ne le touche jamais.
- **Premier administrateur.** Le job `snipe-prepare` crée `admin` sur un nouveau site, avec le mot de passe dans `secret-<tenant><hash>-snipeit-admin-password` (Tâche 2). Tant qu'un site n'a pas d'administrateur, il ne démarre pas et ses pages de configuration ne sont donc jamais ouvertes. La restauration d'une sauvegarde rétablit les utilisateurs présents dans la sauvegarde.
- **Le premier démarrage semble lent.** La sonde de santé (startup probe) vérifie uniquement que le port 80 accepte les connexions, et la sonde de vivacité (liveness probe) attend 300 s avant sa première requête, de sorte qu'une révision peut être `Ready` alors que l'image est encore en train de préparer Laravel. Lisez les journaux avant d'agir.
- **Erreurs de connexion à la base de données.** Snipe-IT lit `DB_USERNAME` / `DB_PASSWORD` / `DB_DATABASE` (noms Laravel) et non `DB_USER` / `DB_PASS` ; le wrapper corrige ces noms. Si le journal affiche `Access denied for user`, comparez l'utilisateur de l'erreur avec `DB_USERNAME` de la Tâche 2 et relancez `$SERVICE-db-init` (cela réinitialise le mot de passe de l'utilisateur à la valeur du secret).
- **Extractions depuis Docker Hub.** Chaque nouvelle révision extrait `snipe/snipe-it` depuis Docker Hub (Lab 4), de sorte qu'une panne de Docker Hub ou qu'une limite de taux (rate limit) se traduit par une révision incapable de tirer son image.
- **Suppression (tear-down).** La destruction du déploiement supprime la base de données et les buckets (`force_destroy`). Exportez d'abord (Lab 7) si vous avez besoin du contenu.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne sont jamais affichés dans le formulaire ; la plateforme les définit. Dans ce wrapper, seuls les métadonnées du module, `resource_creator_identity`, `impersonation_service_account`, `db_host_env_var_name` et `db_port_env_var_name` atteignent le socle ; le reste est déclaré et jamais lu.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier, sauf en cas de personnalisation du module. (par ex., "Snipe-IT : Déployer le système de gestion des actifs informatiques Snipe-IT sur Google Cloud Run avec Cloud SQL géré, réseau sécurisé et mise à l'échelle sans serveur.") |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. (par ex., 'https://docs.radmodules.dev/docs/modules/SnipeIT_CloudRun') |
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
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | **Inerte dans ce wrapper** (non transmis au socle, qui conserve sa propre valeur par défaut `ALWAYS_ALLOW`). |
| `max_revisions_to_retain` | `7` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Yes | **Inerte dans ce wrapper.** `main.tf` fixe le nom d'utilisateur à `DB_USERNAME` et ne lit pas cette variable. |
| `db_name_env_var_name` | `""` | Yes | **Inerte dans ce wrapper.** `main.tf` fixe le nom de la base de données à `DB_DATABASE` et ne lit pas cette variable. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `additional_containers` | `[]` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `additional_services` | `[]` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `application_database_name` | `"crappdb"` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `application_description` | see `variables.tf` | Yes | **Inerte dans ce wrapper.** Non transmise au socle. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | **Inerte dans ce wrapper.** Le nom d'affichage provient de `display_name` (Groupe 3). |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `container_build_config` | see `variables.tf` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `db_password_env_var_name` | `""` | Yes | **Inerte dans ce wrapper.** `main.tf` fixe le nom du mot de passe à `DB_PASSWORD` et ne lit pas cette variable. |
| `enable_mysql_plugins` | `false` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `enable_postgres_extensions` | `false` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `health_check_config` | see `variables.tf` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `job_execution_wait_timeout` | `900` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `module_writable_secret_ids` | `{}` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `mysql_plugins` | `[]` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `network_name` | `""` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `postgres_extensions` | `[]` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `prereq_subnet_cidr_override` | `""` | **No** | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `sql_instance_name` | `""` | **No** | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |
| `startup_probe_config` | see `variables.tf` | Yes | **Inerte dans ce wrapper** (déclarée pour que les variables du socle soient mises en miroir ; non transmise au socle, donc sa modification ne change rien). |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Snipe-IT sous son propre compte de service afin qu'aucune autre application ne puisse lire son `APP_KEY` ou son mot de passe de base de données |
| Lab 3 — Application Identity | Épingler le tag d'image Snipe-IT, renommer le nom d'affichage et découvrir quels champs Snipe-IT de ce groupe prennent effet |
| Lab 4 — Runtime & Scaling | Dimensionner le processeur et la mémoire, supprimer le démarrage à froid de Snipe-IT, comprendre pourquoi l'image n'est pas mise en miroir et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant la page de connexion de Snipe-IT |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Backup & Maintenance | Reprogrammez la sauvegarde de la base de données, effectuez-en une à la demande, visualisez son contenu et suivez la procédure de restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant Snipe-IT, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Ajouter des buckets et un point de montage GCS Fuse, et tester si un fichier importé survit à un redémarrage |
| Lab 12 — Database Backend | Trouvez la base de données et les identifiants de l'application, ajoutez des alias de variables d'environnement pour ceux-ci et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs & Scheduled Tasks | Enchaîner votre propre job après les jobs `db-init` et `migrate` du module, et ajouter un job planifié qui vérifie `/health` |
| Lab 14 — Observability & Health | Déplacer la sonde de vivacité (liveness) de Snipe-IT vers `/health`, créer un test de disponibilité et une règle d'alerte personnalisée |
| Lab 21 — Redis Cache | Voir quelles variables Redis le module injecte par défaut, et pourquoi Snipe-IT ne les utilise pas telles qu'elles sont configurées |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
