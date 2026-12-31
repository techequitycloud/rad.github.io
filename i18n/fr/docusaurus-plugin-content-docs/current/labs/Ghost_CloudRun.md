---
title: "Ghost on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Ghost sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

# Ghost on Cloud Run — Guide de lab {#ghost-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Ghost_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (Tâches 1 à 2) environ 35 à 50 minutes, la plus grande partie consistant à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Ghost est une plateforme de publication open source pour les blogs, les newsletters et les sites payants sur abonnement, c'est une application Node.js adossée à MySQL. Le module **Ghost on Cloud Run** construit une image personnalisée à partir de l'image officielle `ghost:<application_version>` (par défaut `6.83.0`) avec Cloud Build et la déploie en tant que service Cloud Run v2 (gen2) à l'écoute sur le port 2368, connectée à une base de données MySQL 8.0 sur Cloud SQL via la socket Unix Cloud SQL. C'est une fine surcouche : les éléments spécifiques à Ghost proviennent de la configuration partagée de l'application Ghost — l'image (qui ajoute un bundle CA, `curl`, `jq` et le client MySQL à l'image de base), un script de démarrage, un job `db-init` (image `mysql:8.0-debian`) qui crée la base de données `utf8mb4` et son utilisateur, un job `ghost-first-owner` qui crée le propriétaire du site avant qu'il ne soit public, et un compartiment `content` — et tout le reste (réseau, secrets, jobs, sauvegardes, sécurité et surveillance) provient du socle App_CloudRun.

Le script de démarrage effectue cinq opérations avant de céder le relais au point d'entrée de l'image de base : il définit l'URL publique `url` de Ghost sur l'URL de service injectée par le socle (`CLOUDRUN_SERVICE_URL`) ; il mappe les variables `DB_*` du socle vers les paramètres `database__connection__*` de Ghost (un chemin de socket dans `DB_HOST` devient `database__connection__socketPath`) ; il mappe les variables `SMTP_*` vers les paramètres `mail__*` de Ghost ; il libère un verrou de migration knex-migrator datant de plus de deux minutes, ce qu'un démarrage interrompu laisse derrière lui ; et il arrête le démarrage si le site n'a pas encore de propriétaire. Ghost exécute ses propres migrations de base de données au démarrage. Sur un nouveau site, cela se produit au sein du job `ghost-first-owner`, qui démarre Ghost en privé ; après un changement de version, cela se produit au premier démarrage de la nouvelle révision. Avec `enable_nfs = true` (la valeur par défaut), le répertoire de contenu de Ghost — images téléchargées, thèmes et fichiers de configuration — réside sur `/mnt/nfs/content` sur le serveur NFS partagé, ce qui lui permet de survivre aux révisions et à la mise à l'échelle à zéro (scale-to-zero).

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de publication de Ghost. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Tronc commun (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la connexion en tant que propriétaire de Ghost. Tout le monde effectue cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Ghost avec les valeurs par défaut, vous connecter en tant que propriétaire et trouver toutes les ressources créées | 35 à 50 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Ghost sous son propre compte de service afin qu'aucune autre application ne puisse lire son mot de passe de base de données | 20 à 25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Modifier la description du service, passer `application_version` à une version plus récente de Ghost et tracer la nouvelle image et la révision générées | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, conserver une instance chaude et comprendre pourquoi Ghost exécute au maximum une seule instance, et répartir le trafic entre les révisions | 30 à 40 min | Faible | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant Ghost Admin et le site | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un identifiant vers Secret Manager, et étiqueter/annoter le service | 20 à 30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande, vérifier qu'elle contient à la fois la base de données et le contenu de Ghost, et suivre la procédure de restauration | 20 à 30 min | Faible | Un dump à restaurer (effectué dans le lab) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40 min ou plus (CI/CD) | Non | **[Configuration externe requise]** pour CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un compartiment et demander au module de les exécuter sur la base de données de l'application | 20 à 30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Ghost derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé, et y déplacer le dossier `url` de Ghost | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des compartiments et un montage GCS Fuse, et prouver qu'une image téléchargée survit à un redémarrage | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Ghost, et exécuter une rotation automatique des mots de passe de bout en bout | 30 à 40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation enchaîné et un job planifié qui rapporte la taille du répertoire de contenu de Ghost | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de Ghost, ajouter une règle d'alerte personnalisée et comprendre pourquoi aucun test de disponibilité n'est créé | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Identifier les variables Redis injectées par le module et confirmer que Ghost ne les utilise pas | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation détaillée des audits, tenter d'établir un périmètre VPC-SC et vérifier s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Ghost depuis la plateforme RAD, vous connecter en tant que propriétaire et localiser toutes les ressources qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant le service, le job, le bucket, le secret ou la règle déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des éléments des labs de fonctionnalités — se modifient ensuite via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `GHOST_URL`, `DB_SECRET` et `SQL_INSTANCE`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Déploiements** (Deployments), ouvrez votre déploiement, cliquez sur **Mettre à jour** (Update), cochez **Activer le mode avancé** (Enable advanced mode) pour afficher tous les groupes, modifiez les saisies indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms des variables.
- **Modifiable sans risque ou non.** Les champs signalés comme modifiables sans risque (colonne **Modifiable sans risque** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Appliquer les règles de sécurité des mises à jour** (Enforce Update Safe) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec un message d'erreur indiquant la variable, et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Retour arrière** (Revert) avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module demeurent, sauf si vous attribuez le même nom à une nouvelle entrée.
- **Vérifier en consultant l'objet déployé.** Un apply réussi indique seulement que Terraform s'est terminé. Chaque étape de *Vérification* (Verify) lit le service, le job, le bucket, le secret ou la règle en direct, ou teste l'point de terminaison. Des tests de groupe sur ce module ont révélé que plusieurs paramètres s'appliquaient correctement sans effet réel ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Consultez l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules) dans la navigation supérieure de la plateforme RAD, ouvrez **Ghost (Cloud Run)** dans la liste des **Modules de la plateforme** (Platform Modules), et choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Déployer le module** (Deploy Module). Examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (Deployment Confirmation) et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image Ghost avec Cloud Build, crée le secret du mot de passe de la base de données ainsi que celui du propriétaire, et exécute deux jobs avant de démarrer le service : `db-init` crée la base de données MySQL avec `utf8mb4` et l'utilisateur de la base de données, et `ghost-first-owner` démarre Ghost en mode privé, lui permet de créer ses tables et crée le compte propriétaire. Les premiers déploiements prennent généralement **entre 20 et 35 minutes** (Cloud SQL et la compilation de l'image constituent l'essentiel du temps ; Cloud SQL est ignoré si `Services_GCP` fournit déjà l'instance).

3. Une fois l'opération terminée, recherchez les ressources à l'aide de filtres indépendants des noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~ghost" --format="value(metadata.name)" --limit=1)
   PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
   GHOST_URL="https://$SERVICE-$PROJECT_NUMBER.$REGION.run.app"   # the URL Ghost is bound to
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   echo "Service: $SERVICE"; echo "URL: $GHOST_URL"; echo "DB secret: $DB_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

   `GHOST_URL` est la forme avec numéro de projet de l'adresse `run.app` du service, la même valeur que le module publie comme sortie `service_url` et celle que le script de démarrage transmet à Ghost.
   `gcloud run services describe … --format="value(status.url)"` peut afficher l'autre forme `run.app` ; toutes deux permettent d'accéder au service, mais Ghost inscrit la première dans ses liens.

La configuration de base avec les valeurs par défaut : 1 vCPU / 512 Mio, passage à l'échelle zéro avec au plus **un** réplica (`max_instance_count = 1` — voir le lab 4), facturation du processeur basée sur les requêtes, MySQL 8.0 via le socket Cloud SQL (`enable_cloudsql_volume = true`), le partage NFS monté sur `/mnt/nfs` avec le contenu de Ghost sur `/mnt/nfs/content` (`enable_nfs = true`), des variables Redis injectées (`enable_redis = true`, non utilisées par Ghost — lab 21), et deux buckets : `gcs-$SERVICE-data` (provenant de `storage_buckets`) et `gcs-$SERVICE-content` (ajouté par la configuration de Ghost ; aucun élément ne le monte par défaut).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (ex. prod, dev, t1) — la limite est fixée par la contrainte de GCP sur la longueur maximale de 30 caractères des ID de compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (ex. : 'us-central1'). Utilisée comme valeur de repli lorsque la découverte du réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le site est opérationnel :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/"         # expect 200 (the default Casper theme)
   curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/ghost/"   # expect 200 (Ghost Admin)
   ```

   `/` est ce que les sondes de démarrage et de vivacité (liveness) appellent toutes les deux. La sonde de démarrage (startup) attend 90 s avant son premier contrôle et autorise dix échecs, car Ghost migre sa base de données lorsqu'il démarre sur une nouvelle version (la création de tout le schéma a pris environ 61 s dans l'enregistrement de test ; sur un nouveau site, le job `ghost-first-owner` s'en charge avant le démarrage du service).

2. Vérifiez les paramètres de configuration transmis à Ghost :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('CLOUDRUN_SERVICE_URL','database__client','DB_HOST','DB_NAME','DB_USER','DB_PASSWORD','paths__contentPath','GHOST_CONTENT','SMTP_HOST','REDIS_HOST')})"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -E "Using CLOUDRUN_SERVICE_URL|Unix socket|migration lock|Content directory ready"
   ```

   Attendu : `database__client = mysql` ; `DB_HOST` = `/cloudsql/<project>:<region>:<instance>`
   (le socket) ; `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le socle (et non `ghost`) ; `DB_PASSWORD` est une référence de secret ; `paths__contentPath` et `GHOST_CONTENT` valent tous les deux `/mnt/nfs/content` ; `SMTP_HOST` est vide. Le journal (log) affiche `Using CLOUDRUN_SERVICE_URL`, `Detected Unix socket`, une ligne de verrouillage de migration (migration-lock) et `Content directory ready and writable by
   node`.

3. Connectez-vous en tant que propriétaire : ouvrez `$GHOST_URL/ghost/` dans un navigateur. Le job `ghost-first-owner` a créé le propriétaire avant que le site ne soit public, de sorte qu'aucun écran de configuration n'apparaît et qu'un tiers ne peut pas s'approprier le site. Connectez-vous avec `admin@example.com` (le paramètre `admin_email`) et le mot de passe généré, stocké dans le secret `secret-<tenant><hash>-ghost-admin-password` (sortie `admin_password_secret`) :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret "$(gcloud secrets list --project "$PROJECT" --filter='name~ghost-admin-password' --format='value(name)' --limit=1)"
   ```

   Modifiez le mot de passe et l'adresse dans votre profil ; le secret conserve uniquement le premier mot de passe. Publiez ensuite un court article et ouvrez-le à l'adresse `$GHOST_URL/` pour confirmer que les écritures parviennent bien à la base de données.

4. **Le courrier n'est pas configuré par défaut.** `SMTP_HOST` est vide, de sorte que Ghost ne dispose d'aucune liaison de messagerie fonctionnelle (Google Cloud bloque le port de sortie 25). Ghost 6 envoie normalement un code par e-mail à chaque connexion depuis un navigateur qu'il ne connaît pas ; comme ce code ne peut pas être envoyé, le module le désactive tant qu'aucun serveur de messagerie n'est défini, et vous vous connectez avec le seul mot de passe. Configurez SMTP (Lab 6) pour les inscriptions de membres et les newsletters ; à partir de ce moment, Ghost envoie le code de connexion à l'adresse du membre de l'équipe, veillez donc à utiliser une adresse que vous consultez.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Ghost sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la protection optionnelle par refus IAM (IAM-deny fence) et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la protection nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Project Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant destinataires pour les alertes et notifications de surveillance. (ex. : ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes sous forme de paires clé-valeur appliquées à toutes les ressources créées par ce module. À utiliser pour appliquer les politiques de marquage organisationnelles telles que le centre de coûts, l'environnement ou l'équipe propriétaire. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et traits d'union) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié se voit attribuer uniquement les rôles de réseau, de client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Si le champ est vide, le compte partagé est utilisé. Le fait de basculer un déploiement en cours d'exécution peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet à ces ressources. Nécessite dedicated_service_account_id. Le déployeur doit disposer de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à continuer d'accéder aux ressources protégées de cette application lorsque fence_enabled est activé : la personne qui effectue le déploiement et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "blog" } # lowercase keys/values
dedicated_service_account_id = "ghost-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et à la création du compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: ghost-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~ghost-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-content" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Ghost still works under the new identity (DB password, Cloud SQL socket and NFS reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparaison avec le compte partagé du tenant : répertoriez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour consulter l'attribution par secret : `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Protection (visite guidée en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan évalue d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'opération échoue au moment de la génération du plan** (plan time) avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` associée aux ressources de l'application ainsi qu'une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- La modification de `dedicated_service_account_id` après coup réaffecte tous les jobs ainsi que le service ; effectuez cette opération lors d'une période calme. Le fait de vider ce champ ramène Ghost sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est limité à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` correspondent à de véritables attributions IAM sur le projet, et non pas seulement à des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

La réversion du compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par l'apply.

---

*Vérifié le `App_CloudRun` ; non réexécuté sur Ghost.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à obtenir une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"ghost"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne pas contenir d'espaces (ex. : 'ghost', 'ghost-prod'). |
| `display_name` | `"Ghost Publishing"` | Oui | Nom convivial de l'application. Affiché dans l'interface de la plateforme, la console Cloud Run et les tableaux de bord de surveillance (ex. : 'Ghost Publishing', 'Ghost Production'). |
| `description` | voir `variables.tf` | Oui | Brève description de l'objet de l'application. Renseigne le champ de description du service Cloud Run et la documentation de la plateforme (ex. : 'Ghost Publishing Platform on Cloud Run'). |
| `application_version` | `"6.83.0"` | Oui | Tag de version appliqué à l'image de conteneur et utilisé pour le suivi des déploiements. Incrémentez cette valeur pour déclencher le build d'une nouvelle image et une nouvelle révision (ex. : '6.83.0', 'latest'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
description         = "Ghost publishing platform (lab)"   # becomes the Cloud Run service description
application_version = "<a newer 6.x tag>"                 # must exist as ghost:<tag> on Docker Hub
```

Choisissez un tag répertorié sur la page `ghost` de Docker Hub qui soit plus récent que celui en cours d'exécution ; le build l'utilise comme image de base (`FROM ghost:<application_version>`).

**Ce que font les champs propres à Ghost dans ce groupe :**

- `description` est **actif** : le wrapper l'intègre dans la configuration de Ghost, et le module socle l'écrit dans le champ de description du service Cloud Run. La description du job `db-init` utilise le même texte.
- `display_name` est **inerte** sur cette variante. Le wrapper le transmet comme nom d'affichage du module socle, mais celui-ci récupère le nom d'affichage depuis la configuration de Ghost (laquelle n'en définit aucun). Le tableau de bord de surveillance s'intitule donc toujours `Cloud Run Application`, quel que soit le texte saisi.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** (Update) en mode avancé. Le changement de version exécute Cloud Build (environ 3 à 5 minutes) et crée une nouvelle révision ; la description met à jour le service en place. Rien n'est détruit. Lors du premier démarrage de la nouvelle révision, Ghost applique les migrations de base de données. Pensez à effectuer une sauvegarde au préalable (Lab 7) — un retour arrière (rollback) sur la révision n'annule pas une migration.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# The image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/ghost:<your tag> (or its digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Lisez ensuite la version renvoyée par Ghost et vérifiez que votre article est toujours présent :

```bash
curl -s "$GHOST_URL/ghost/api/admin/site/" | python3 -m json.tool | grep -E '"version"|"url"'
curl -s "$GHOST_URL/" | grep -o "<title>[^<]*</title>"
```

L'article est conservé car il se trouve dans Cloud SQL et que le répertoire de contenu est stocké sur NFS, et non dans la révision. *Montée de version, build et nouvelle révision vérifiés le `App_CloudRun` ; le build personnalisé de Ghost est attesté par la référence du 14-09-2026, qui a reconstruit l'image et y a déployé les révisions.*

#### Pour aller plus loin {#explore-further-1}

- La valeur `latest` est acceptée, mais le tag est alors réutilisé pour chaque build, ce qui empêche de savoir ce qui s'exécute d'après le tag. Pour voir exactement ce qui tourne, lisez plutôt le **digest** de l'image depuis la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Nouvel apply avec la *même* version : aucun nouveau build ni aucune nouvelle révision ne sont créés — un rebuild nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant orphelins ou en détruisant les anciens.
- La somme de `application_name` et `tenant_id` doit respecter la limite de 63 caractères pour le nommage — une vérification lors de l'étape de plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `description = "Ghost - Professional publishing platform"`. Laissez `application_version` sur
la valeur incrémentée : Ghost ne prend pas en charge l'exécution d'une ancienne version avec une base de données migrée par une version plus récente.

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Ghost, définir le nombre d'instances en cours d'exécution et comprendre pourquoi le maximum est de un, puis déployer en toute sécurité avec le fractionnement du trafic.

**Vous allez :** augmenter le CPU et la mémoire · passer à un mode avec allocation permanente du CPU · maintenir une instance active (warm) et consulter les comptes d'instances · attribuer un tag et répartir le trafic entre les révisions.
**Temps :** 30 à 40 min · **Coût :** faible — une instance toujours active avec un CPU alloué en permanence pendant l'application des paramètres du lab ; retour à la normale à la fin · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure sous-jacente (secrets, stockage, IAM) sans déployer le conteneur de l'application Ghost. Utile pour les déploiements par étapes ou les flux privilégiant l'infrastructure. |
| `container_image_source` | `"custom"` | Oui | Détermine l'origine de l'image de conteneur. Utilisez '' pour déployer directement l'image officielle Ghost, ou 'custom' pour compiler une image modifiée à partir du code source via Cloud Build. Laissez vide pour utiliser la valeur par défaut du module (ex. : '' ou 'custom'). |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer sur Cloud Run. Laissez vide pour utiliser l'image Ghost par défaut. À surcharger lors du déploiement d'une image personnalisée ou mise en miroir (ex. : 'us-docker.pkg.dev/my-project/my-repo/ghost:6.83.0'). |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (ex. : '1000m' = 1 vCPU) ou en nombres entiers (ex. : '2'). Ghost requiert un minimum de 1 vCPU pour un fonctionnement fiable ; 2 vCPU sont recommandés en production. Réglé par défaut à 1 vCPU pour un usage léger/standard (consommation observée bien inférieure à un cœur) ; passez à 2000m pour la production avec traitement intensif d'images ou gestion de membres (ex. : '2000m'). |
| `memory_limit` | `"512Mi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi (ex. : '512Mi', '4Gi'). Ghost requiert un minimum de 512Mi pour un fonctionnement fiable ; 4Gi sont recommandés en production avec des fonctionnalités d'adhésion actives. Réglé par défaut à 512Mi pour un usage léger/standard (environ 150Mi observés) ; passez à 1Gi ou plus pour la production avec de l'adhésion active (ex. : '4Gi'). |
| `cpu_always_allocated` | `false` | Oui | Si défini sur true, le CPU est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Valeur par défaut : false (facturation basée sur les requêtes) : Ghost dessert le contenu à la demande. Définissez sur true si vous comptez sur le planificateur interne de Ghost exécuté SANS requête entrante — publication d'articles planifiés et envois d'e-mails groupés pour les membres/lettres d'information (dans la stack RAD, les e-mails passent par Listmonk, donc false convient généralement). |
| `container_port` | `2368` | Oui | Port TCP sur lequel l'application Ghost écoute à l'intérieur du conteneur. Cloud Run achemine le trafic HTTP entrant vers ce port. Doit correspondre au port sur lequel Ghost écoute. Valeur par défaut : 2368 (ex. : 2368). |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; l'association de `gen1` avec l'un ou l'autre est rejetée lors du plan. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour qu'une requête unique s'exécute avant de renvoyer un délai d'attente (timeout) 504. À augmenter pour les opérations Ghost de longue durée telles que l'envoi de lettres d'information ou le traitement d'images. Plage valide : 0 à 3600 (ex. : 300). |
| `enable_cloudsql_volume` | `true` | Oui | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix (sur le chemin cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL MySQL. Requis lorsque Ghost se connecte à Cloud SQL via un chemin de socket. À désactiver uniquement en cas de connexion par TCP avec une IP directe. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de type Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration Cloud Run avancée non exposée en tant d'attribut Terraform de premier niveau (ex. : &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }). |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués spécifiquement à la ressource de service Cloud Run. S'ajoutent à resource_labels et peuvent être utilisés pour l'attribution des coûts au niveau du service ou le regroupement opérationnel (ex. : &#123; category = "production", tier = "frontend" }). |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages en environnement de production. À désactiver uniquement si l'image est déjà disponible dans un registre privé. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour des déploiements canari (canary) ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la révision la plus récente. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (valeur par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 en clair lorsque l'application le prend en charge (ex. : 'http1' ou 'h2c'). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix de Cloud SQL Auth Proxy est monté. La configuration de la base de données de l'application doit référencer ce chemin lors de l'utilisation de connexions par socket. Utilisé uniquement lorsque enable_cloudsql_volume est à true (ex. : '/cloudsql'). |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coûts et prévient une mise à l'échelle incontrôlée. Doit être supérieur ou égal à min_instance_count. Valeur par défaut : 1. Ghost ne prend pas en charge plusieurs instances ; chacune exécuterait son propre planificateur pour les articles planifiés et les lettres d'information. N'augmentez cette valeur que si vous l'acceptez (ex. : 1). |
| `min_instance_count` | `0` | Oui | Instances maintenues actives (warm). `0` = réduction à zéro. |

**Remarques spécifiques au module.** `min_instance_count` et `max_instance_count` s'appliquent au service. Les valeurs par défaut sont 0 et 1 : Ghost passe à zéro instance au repos et s'exécute sur une seule instance au maximum. Le maximum est de 1 car Ghost ne prend pas en charge plusieurs instances ; chacune exécuterait son propre planificateur pour les articles planifiés et les lettres d'information. `container_port`, `cpu_limit`, `memory_limit`, `cpu_always_allocated`, `enable_cloudsql_volume` et `container_image_source` sont actifs.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster image processing and Admin
memory_limit         = "1Gi"     # the module's guidance for active membership sites (default 512Mi)
cpu_always_allocated = true      # CPU between requests, for Ghost's in-process scheduler
min_instance_count   = 1         # one warm instance: no cold start, the scheduler keeps running
max_instance_count   = 1         # the default: one Ghost process
timeout_seconds      = 600       # large image uploads and imports
service_labels       = { tier = "blog" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place (in-place) du service et à la création de **nouvelle révision unique**. Comptez environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 1Gi`, `cpu-throttling: 'false'` (allocation permanente), `timeoutSeconds: 600`, ainsi que votre label et votre annotation — et `minScale: '1'` avec `maxScale: '1'`.
*Modifications de ressource, de mode de facturation et de label vérifiées le `App_CloudRun` ; non réexécutées sur Ghost. Le fait que les comptes d'instances atteignent le service est déduit du code du module.*

#### Pour aller plus loin {#explore-further-2}

- **Fractionnement du trafic / déploiement canari.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et conservez 90 % sur la précédente, avec un tag stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"` ; chaque tag dispose de sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée de type REVISION sans `revision`, entraînent l'échec du plan. Les deux révisions partagent une base de données unique ; ne fractionnez donc le trafic qu'entre des révisions d'une même version de Ghost.
- **Articles planifiés.** Ghost publie les articles planifiés depuis le processus en cours d'exécution. Lorsque l'instance est arrêtée en cas d'inactivité (valeur par défaut, `min_instance_count = 0`), aucun planificateur ne s'exécute ; un article planifié pour une heure creuse n'est pas publié à ce moment-là. On ignore si Ghost rattrape son retard au prochain démarrage. `cpu_always_allocated = true` n'aide que lorsqu'une instance est active.

#### Points de vigilance {#watch-out-for-2}

- **Au plus une instance par défaut.** Ghost est conçu pour s'exécuter sous la forme d'un processus unique : son planificateur et ses caches sont propres à chaque processus, et le script de démarrage libère un verrou de migration en supposant qu'aucune autre instance n'est en train de migrer. Si vous augmentez `max_instance_count`, un pic de trafic peut lancer plusieurs instances Ghost simultanément face à une base de données et un répertoire de contenu uniques, chacune dotée de son propre planificateur pour les articles planifiés et les lettres d'information. N'augmentez cette valeur que si vous l'acceptez.
- Une valeur de `memory_limit` inférieure à 512 Mio est rejetée par Cloud Run gen2.
- `container_port` doit rester à 2368 — c'est sur ce port que Ghost écoute.
- `execution_environment = "gen1"` est refusé lors de l'étape de plan lorsque NFS est activé.
- Modifier `container_image_source` pour autre chose que `custom` déploie une image dépourvue de script de démarrage. Par conséquent, Ghost ne bénéficie d'aucun mappage de base de données, d'aucun `url` ni de la préparation du répertoire de contenu. Le texte de son formulaire suggère que `''` déploie l'image officielle ; en réalité, une valeur vide bascule sur le build `custom` du module.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
cpu_always_allocated = false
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

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Ghost et exiger une authentification Google avant quiconque ne puisse voir le site ou Ghost Admin.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** nul · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé sur la dernière valeur lorsque Cloud Armor/CDN est activé (Lab 10). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **No** | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application Ghost. Utilise l'intégration IAP native de Cloud Run — aucun répartiteur de charge (load balancer) requis. Lorsqu'il est activé, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. Recommandé pour les déploiements internes ou destinés aux administrateurs. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est true. Utilisez le format 'group:name@example.com'. Préféré aux utilisateurs individuels pour la gestion des accès à l'échelle d'une équipe. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque l'IAP est activé (par ex., ['group:engineering@example.com']). |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucune modification de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$GHOST_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `$GHOST_URL/ghost/` renvoie 200.
*Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Ghost.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède au site. L'IAP couvre l'ensemble du service, le blog public est donc également fermé — utilisez-le pour un Ghost privé ou de staging, et non pour une publication publique.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne soit modifié. C'est intentionnel : activer l'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Ghost joignable par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Ghost (SMTP, Stripe, recherches oEmbed) via Cloud NAT. Vérifiez que le service renvoie toujours des codes 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'invoker manquante ; la page 404 de Ghost = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec l'élément `enable_cdn` du Lab 10.
- L'IAP ajoute une connexion en amont de Ghost ; Ghost Admin nécessite toujours sa propre connexion pour le personnel derrière celle-ci.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver l'IAP restaure la liaison d'invoker public.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · voir une variable en clair nommée comme un identifiant être convertie en secret · ajouter une annotation personnalisée de service et des étiquettes de service.
**Durée :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | voir `variables.tf` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour les configurations Ghost non sensibles telles que les paramètres SMTP, les indicateurs de fonctionnalités (feature flags) ou les points de terminaison d'API. Le point d'entrée mappe SMTP_* vers la configuration native mail__* de Ghost lorsque SMTP_HOST est défini (les variables mail__* explicites ont la priorité). Utilisez le port 587 (STARTTLS, SMTP_SSL=false) ou 465 (SSL implicite, SMTP_SSL=true) — Google Cloud bloque tout le trafic sortant sur le port 25. Pour les valeurs sensibles, utilisez plutôt secret_environment_variables (par ex., &#123; SMTP_HOST = "smtp.example.com", SMTP_PORT = "587" }). |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution ; le texte clair n'est jamais stocké dans l'état Terraform (par ex., &#123; API_KEY = "my-api-key-secret", DB_PASSWORD = "ghost-db-password" }). |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte sous forme de secret avec le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de procéder aux opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. Augmentez cette valeur si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0 à 300 (par ex., 30). |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifié sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles de l'organisation restreignant l'emplacement) :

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

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets, et une nouvelle révision (~3 min).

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence secrète y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non réexécuté sur Ghost.*

**Utilisation par Ghost de ce groupe : mail.** `environment_variables` est fourni avec les clés SMTP de Ghost
(`SMTP_HOST` vide, `SMTP_PORT = "587"`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SSL = "false"`,
`EMAIL_FROM = "ghost@example.com"`). Lorsque `SMTP_HOST` n'est pas vide, le script de démarrage les mappe vers les variables 
`mail__transport = SMTP`, `mail__options__*` et `mail__from` de Ghost ; toute variable `mail__*` que vous
définissez vous-même l'emporte. Passer `environment_variables` remplace l'ensemble de la correspondance ; par conséquent, pour activer la messagerie, redéfinissez les clés SMTP avec de vraies valeurs et placez le mot de passe dans Secret Manager :

```hcl
environment_variables = {
  SMTP_HOST  = "<your-smtp-host>"
  SMTP_PORT  = "587"            # 587 with SMTP_SSL = "false" (STARTTLS), or 465 with "true"
  SMTP_USER  = "<your-smtp-user>"
  SMTP_SSL   = "false"
  EMAIL_FROM = "<your-sender-address>"
}
secret_environment_variables = { SMTP_PASSWORD = "<a secret holding the SMTP password>" }
```

Recherchez ensuite `Mapped SMTP_* to Ghost mail__* config` dans les journaux du service. Ce mappage provient du script de démarrage du module ; l'envoi de messages via celui-ci ne faisait pas partie du rapport de test — *code uniquement*.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le suffixe `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.
- L'élément `SMTP_PASSWORD` défini dans `environment_variables` est automatiquement déplacé vers Secret Manager (car il est nommé comme un identifiant), il n'est donc pas exposé même si vous l'y placez ; `secret_environment_variables` reste toutefois l'emplacement le plus propre.

#### Rétablir {#revert-4}

Rétablissez `environment_variables` aux valeurs par défaut SMTP du module indiquées dans le tableau des paramètres (ou `{}`), `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de Ghost, en effectuer une à la demande, voir ce que contient une sauvegarde et savoir comment en restaurer une.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · lancer une sauvegarde à la demande et ouvrir l'archive · parcourir (ou exécuter) une restauration.
**Temps :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** une restauration nécessite un fichier mis en attente dans `gs://gcs-$SERVICE-backups/`. Ghost ne fournissant pas de dump de validation, l'étape de restauration utilise une sauvegarde effectuée lors de ce lab, et elle **restaure par-dessus la base de données en production**.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où s'exécute le job automatisé de sauvegarde de la base de données et de NFS. Utilise le format cron Unix standard en UTC. Laisser vide pour désactiver les sauvegardes planifiées. (ex. : '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, les plus anciennes sont supprimées et les trois plus récentes sont conservées. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'importation de base de données lors du déploiement. Lorsqu'elle est définie sur true, le module exécute un job Cloud Run pour restaurer le fichier de sauvegarde spécifié par backup_file à partir de la source définie par backup_source. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' pour importer depuis un identifiant de fichier Google Drive. GCS est recommandé en production pour de meilleures sécurité et performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'identifiant de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. Pour les sources GCS, tous les formats sont pris en charge. Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'sql', 'gz', 'tar') |

#### Étape 1 — Configurer {#step-1--configure-5}

**`backup_uri` ne fait rien.** Ce module possède également un champ `backup_uri` demandant un URI
`gs://` complet. Le wrapper ne le transmet pas, sa valeur n'est donc jamais utilisée ; l'importation lit uniquement
`backup_file` (sur le formulaire), un chemin situé à l'intérieur du bucket de sauvegardes du module.

#### Étape 1 — Configurer {#step-1--configure-6}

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
gcloud storage cp "$LATEST" ./ghost-backup.tar.gz
tar -tzf ghost-backup.tar.gz | head -20
```

*Vérifié sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md)), Lab 7, qui exécute le même job d'exportation vers le même chemin Cloud SQL pour MySQL et, tout comme Ghost, utilise NFS ; non réexécuté sur Ghost.* Là-bas, l'exportation était un
`.tar.gz` contenant `database.sql` (un dump MySQL des tables de l'application) et `nfs_files/`, une copie du partage NFS. Pour Ghost, cela signifie que `database.sql` contient les articles, les membres, les utilisateurs du staff et les paramètres, et que
`nfs_files/` doit contenir `content/` — les images téléchargées, les thèmes et les fichiers de configuration — car c'est là que Ghost les écrit sur ce module (Tâche 2).

**Restauration (facultative, déploiements de lab uniquement).** L'importation lit le fichier nommé dans
`backup_file` sur le formulaire (par défaut `backup.sql`) à l'intérieur du bucket de sauvegardes. Placez la partie base de données de l'archive sous ce nom, puis appliquez une deuxième mise à jour :

```bash
tar -xzf ghost-backup.tar.gz                      # then find database.sql in the listing above
gcloud storage cp <path-to>/database.sql "gs://gcs-$SERVICE-backups/backup.sql"
```

```hcl
enable_backup_import = true     # restore once during this apply
backup_source        = "gcs"
backup_format        = "sql"
```

Ceci restaure uniquement la base de données ; les fichiers de contenu de Ghost restent tels qu'ils sont sur le partage NFS. La restauration n'a pas été exécutée sur Ghost ou sur la référence MySQL — considérez-la comme du *code uniquement*.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Pour une copie portable du contenu seul, utilisez **Settings → Advanced → Import/Export** propre à Ghost (un export JSON des articles et des paramètres) ; cela n'inclut ni les images ni les thèmes.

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

> **Objectif :** activer Binary Authorization pour le service, voir ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances · voir une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Temps :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion Cloud Build v2 GitHub et un trigger de push. Nécessite `github_repository_url` (vérification au moment du plan) et un token ou un token stocké existant. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. Pour le générer : GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Portées requises : repo, admin:repo_hook, workflow, read:user, user:email, read:org. S'exclut mutuellement avec github_app_installation_id. |
| `github_app_installation_id` | `""` | Oui | Identifiant d'installation de l'application Cloud Build GitHub, utilisé comme alternative à un jeton d'accès personnel pour s'authentifier auprès de GitHub. Pour le trouver : GitHub Settings → Applications → Configure Google Cloud Build → copiez l'identifiant depuis l'URL (ex. : .../installations/12345678). S'exclut mutuellement avec github_token. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD des déploiements directs Cloud Build vers un pipeline géré Google Cloud Deploy avec des étapes de promotion définies. Permet une livraison progressive contrôlée avec des approbations facultatives entre les étapes. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy déployant automatiquement sur dev ; procédez à la promotion vers staging et prod via la console Cloud ou 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et le service Cloud Run associé. Les noms des étapes deviennent les noms de profil Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est à true. Pipeline par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien par défaut : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-7}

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

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le trigger (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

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

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Binary Authorization vérifié sur `App_CloudRun` ; le pipeline GitHub constitue une configuration externe et ne fait pas partie de cet enregistrement.*

`binauthz_evaluation_mode` ne figure pas sur le formulaire de Ghost, et ce wrapper ne le transmet pas : le mode d'évaluation provient de la politique Binary Authorization du projet (créée en tant que `ALWAYS_ALLOW` lorsque le module la crée). Un trigger CI/CD effectue le build à partir de **votre** dépôt, pointez-le donc vers un fork qui contient le Dockerfile et le script de démarrage de Ghost ; le déploiement par défaut effectue le build à partir des fichiers propres du module et ne nécessite aucun dépôt.

#### Pour aller plus loin {#explore-further-6}

- **Règles de protection (guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : le trigger fonctionnant, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien par défaut.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy est un **deuxième chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement pré-construit Cloud Deploy met en miroir son image comme le chemin direct.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le trigger et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

<!-- translated-from: docs/labs/Ghost_CloudRun.md @ ce7fdd13 sha256:36d13ccef7a4 -->

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données Ghost dans le cadre d'un
> déploiement.

**Vous allez :** stocker deux scripts MySQL interdépendants dans un bucket · les exécuter via le
job du module · prouver qu'ils se sont exécutés dans l'ordre, en tant qu'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les
scripts. Ce lab utilise le propre bucket de sauvegardes du module, qui existe toujours.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute le job `$SERVICE-custom-sql`, exécutant chaque `.sql` sous le chemin dans l'ordre lexicographique. Nécessite un bucket, un chemin et une base de données (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est à true (par ex., 'my-sql-scripts-bucket'). |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (par ex., '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est à true (par ex., 'scripts/init/', 'migrations/v2/'). |
| `custom_sql_scripts_use_root` | `false` | Yes | `true` s'exécute en tant qu'utilisateur root de l'instance au lieu de l'utilisateur de l'application. |
| `nfs_instance_name` | `""` | **No** | Cible une machine virtuelle NFS spécifique au lieu d'utiliser la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour une machine virtuelle NFS intégrée (inline, mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`nfs_instance_name` et `nfs_instance_base_name`** se trouvent également dans ce groupe sur Ghost. Ils permettent
de choisir le serveur NFS derrière `enable_nfs` : une machine virtuelle existante par son nom, ou le nom de base pour celle que ce
déploiement crée lorsqu'aucune n'est trouvée. Laissez les deux sur leurs valeurs par défaut sur un socle `Services_GCP`,
qui fournit le serveur sur lequel résident les contenus de Ghost.

#### Étape 1 — Configurer {#step-1--configure-8}

Mettez en place deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue clairement :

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

Attendez-vous à voir `Found 2 SQL script(s)`, `Executing scripts as application user: …`, puis `01-create.sql`
avant `02-insert.sql`, chacun suivi de `✓ Script … executed successfully`. *Vérifié sur
WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md)), Lab 9 ; non réexécuté sur Ghost.* Pour afficher la ligne, ouvrez **Cloud SQL Studio** sur
`$SQL_INSTANCE`, connectez-vous à la base de données Ghost avec l'utilisateur et le mot de passe du Lab 12 et exécutez
`SELECT * FROM lab_order;`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-user.sql` avec `CREATE USER IF NOT EXISTS 'labreader'@'%' IDENTIFIED BY '<pw>';` et
  exécutez-le avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe
  vide n'exécuterait silencieusement rien).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute. Écrivez des scripts
  idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables de Ghost à partir de SQL : Ghost met en cache les paramètres en mémoire et ses migrations
  attendent son schéma. Utilisez Ghost Admin ou l'API d'administration.
- `use_root = true` exécute du SQL arbitraire avec des privilèges à l'échelle de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket et le chemin ; faites un apply. Supprimez les
fichiers mis en place avec `gcloud storage rm "gs://gcs-$SERVICE-backups/sql/**"`. La table `lab_order` reste dans
la base de données ; supprimez-la depuis Cloud SQL Studio si vous le souhaitez.

---



---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Ghost derrière un répartiteur de charge HTTPS mondial doté d'un pare-feu applicatif web (WAF),
> d'un CDN facultatif et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée le répartiteur de charge et bascule le trafic entrant) · atteindre
Ghost sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de
redirection globale, une adresse IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une règle de sécurité de pare-feu d'application web (WAF) Cloud Armor placée derrière un répartiteur de charge HTTPS mondial (Global HTTPS Load Balancer). Fournit une protection contre les menaces du Top 10 de l'OWASP, une atténuation des attaques DDoS et des contrôles de listes d'autorisation/de refus d'adresses IP. Lorsqu'il est activé, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour autoriser les plages IP d'un bureau ou d'un VPN pour un accès direct au service Cloud Run ou à Cloud SQL (par ex., ['203.0.113.0/24', '198.51.100.0/24']). |
| `application_domains` | `[]` | Yes | Liste de noms de domaine personnalisés à associer au répartiteur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'adresse IP du répartiteur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor est à true (par ex., ['app.example.com', 'www.example.com']). |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur le répartiteur de charge HTTPS mondial pour mettre en cache les ressources statiques et les réponses d'API aux emplacements en périphérie de Google. Réduit la latence pour les utilisateurs finaux et décharge le trafic du service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Sert de filet de sécurité : les images au-delà de ce nombre peuvent être supprimées par d'autres politiques de nettoyage, mais ne sont pas supprimées indépendamment. S'applique uniquement au référentiel créé en interne (inline) et est limité aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention (par ex., 7). |
| `delete_untagged_images` | `true` | Yes | Lorsque cette option est activée (true), supprime automatiquement les images de conteneur non étiquetées (couches orphelines et artefacts de build intermédiaires) du référentiel Artifact Registry créé en interne (inline). N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même référentiel ne sont pas touchées (par ex., true). REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé en interne. Dans un déploiement avec un module socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées du référentiel Artifact Registry créé en interne (inline). Les images comprises dans le quota max_images_to_retain sont toujours conservées quel que soit leur âge. N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. Définissez sur 0 pour désactiver la suppression basée sur l'âge (par ex., 30). REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé en interne. Dans un déploiement avec un module socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, table de routage d'URL, IP globale,
certificat, proxy HTTPS, règles de redirection) et à une modification du trafic entrant sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes
supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Ghost through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                 # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/"                               # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux, et les deux
URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Ghost.*

**Transférez la `url` de Ghost vers le nouveau nom d'hôte.** Ghost écrit la `url` qu'il a configurée dans chaque lien,
URL d'image, balise canonique et flux RSS, et ne sert Ghost Admin que sur cette origine. Le module
la définit à partir de `CLOUDRUN_SERVICE_URL` — l'adresse `run.app` que le répartiteur de charge vient de fermer. Le
script de démarrage donne la plus haute priorité à une variable d'environnement explicite `url`, définissez-la donc
(Lab 6) et relancez un apply :

```hcl
environment_variables = {
  url       = "https://<lb-host-or-domain>"   # Ghost's public URL; admin__url follows it unless set
  SMTP_HOST = ""                              # restate the SMTP defaults you want to keep
  SMTP_PORT = "587"
  SMTP_SSL  = "false"
  EMAIL_FROM = "ghost@example.com"
}
```

Le journal affiche alors `Using explicit URL from environment` et `/ghost/` se charge via le
répartiteur de charge — *code uniquement* : l'ordre de priorité se trouve dans le script de démarrage, mais cela n'a pas été exécuté.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `blog.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["blog.<your-domain>"]` et utilisez cet hôte pour `url`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/favicon.ico" | grep -i -E "age|cache"`
  lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes à se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Modifier `url` réécrit les liens générés par Ghost à partir de ce moment-là ; les liens déjà stockés dans le contenu
  des publications conservent l'ancien hôte. Décidez du nom d'hôte définitif avant de publier.
- Le CDN met en cache les pages publiques ; Ghost Admin (`/ghost/`) et les pages des membres sont personnalisées. Attendez-vous
  à voir des pages obsolètes après la publication jusqu'à l'expiration du cache.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière (rollback) supprime le répartiteur de charge, la règle, le certificat et l'adresse IP, et remet le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez également l'entrée `url` de `environment_variables`, sous
peine que Ghost continue de pointer vers le nom d'hôte supprimé. Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et des montages GCS Fuse, et prouver qu'une image importée dans Ghost
> survit à un redémarrage.

**Vous allez :** ajouter un bucket et un montage GCS Fuse · relire le montage NFS · effectuer une
opération d'écriture, de redémarrage et de lecture sur une image importée.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Commutateur principal pour `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **No** | Liste des buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au nom du projet et de l'application), une classe de stockage, le versionage, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est défini sur true. Exemple : [&#123; name_suffix = "content", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `true` | **No** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. REQUIS pour le contenu durable de Ghost : les images importées, les thèmes et les paramètres sont écrits sous &lt;nfs_mount_path>/content. Avec enable_nfs = false, Ghost conserve son contenu sur son propre disque de conteneur, qui ne survit pas au remplacement d'une instance. Lorsqu'il est activé, configurez le chemin de montage du conteneur à l'aide de nfs_mount_path. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Le répertoire de contenu de Ghost (images importées, thèmes, paramètres) est placé sous &lt;nfs_mount_path>/content, et GHOST_CONTENT ainsi que paths__contentPath y sont définis automatiquement -- sans ces deux éléments, les importations atterrissent sur le disque éphémère du conteneur et sont perdues lors du remplacement de l'instance. Utilisé uniquement lorsque enable_nfs est défini sur true. (par ex., '/mnt/nfs', '/mnt', '/data') |
| `gcs_volumes` | `[]` | **No** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "content", bucket_name = "my-ghost-content", mount_path = "/var/lib/ghost/content", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **No** | Crée le trousseau de clés CMEK du projet/`storage-key` s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **No** | Crée une clé KMS Artifact Registry et l'accorde à l'identité de service du registre. **[External]** dans le sens où cela modifie l'état KMS du projet. |

#### Étape 1 — Configurer {#step-1--configure-10}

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

`storage_buckets` remplace la liste du module, veuillez donc reformuler `data`. Le bucket `content` provient
de la configuration de Ghost, et non de cette liste, et conserve la valeur que vous définissez ici. Ne montez pas de bucket
sous `/var/lib/ghost/content` tant que `enable_nfs = true` : Ghost lit `/mnt/nfs/content`, un tel
montage reste donc permanent et vide (la configuration d'exemple du module faisait exactement cela).

#### Étape 2 — Apply {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /mnt/nfs, and /cloudsql
```

*La création des buckets et les montages GCS Fuse sont vérifiés sur `Odoo_CloudRun` ; non réexécutés sur Ghost.*

**Écriture, redémarrage et lecture sur une image importée.**

1. Dans Ghost Admin, ouvrez une publication, insérez une image depuis votre ordinateur, puis publiez-la ou mettez-la à jour.
2. Forcez une nouvelle révision (la mise à l'échelle à zéro a le même effet) :

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   ```

3. Rechargez la publication : l'image doit toujours s'afficher. Son URL a la forme
   `$GHOST_URL/content/images/<year>/<month>/<file>`, et le fichier se trouve dans
   `/mnt/nfs/content/images/…` sur le partage. (La prochaine mise à jour (**Update**) supprime `LAB_RESTART` ; c'est
   sans conséquence.)

*Vérifié sur Ghost lui-même lors de la référence 2026-09-14 : une image importée via l'API Admin
a atterri sous `/mnt/nfs/content/images/` et a été relue de manière identique octet par octet après deux modifications
de révision et une reconstruction complète de l'image.*

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- Modifiez `nfs_mount_path` en `/mnt/share` : le module déplace `paths__contentPath` et
  `GHOST_CONTENT` avec lui vers `/mnt/share/content`. Il s'agit d'un nouveau répertoire **vide** -- Ghost
  l'initialise avec le thème par défaut au démarrage, mais vos images importées restent dans l'ancien
  répertoire sur le partage. Ne faites cela que lors d'un déploiement initial.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez pas `enable_nfs` sur un site contenant du contenu.** Ghost conserve alors son contenu sur le
  disque propre du conteneur : les importations disparaissent lors du prochain redémarrage ou de la mise à l'échelle à zéro, tandis que les publications
  qui y font référence subsistent dans la base de données, ce qui fait que le site affiche des images cassées plutôt qu'une
  erreur.
- La suppression d'une entrée de `storage_buckets` (y compris l'élément par défaut `data`) supprime ce bucket et
  son contenu (`force_destroy` a la valeur true par défaut).
- Le texte du formulaire de `enable_nfs` décrit « une instance Cloud Filestore (NFS) » ; sur une
  fondation `Services_GCP`, le partage est la machine virtuelle NFS partagée.
- `execution_environment = "gen1"` avec NFS ou GCS Fuse est rejeté lors du plan (Lab 4).

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et retire le montage supplémentaire.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** identifier le composant MySQL de Ghost et faire pivoter son mot de passe automatiquement — et observer le
> comportement d'un Ghost en cours d'exécution pendant l'opération.

**Vous allez :** identifier quelles variables désignent réellement la base de données · activer la rotation automatique des
mots de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) ·
**Prerequisites / external setup :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **No** | Moteur de base de données Cloud SQL à provisionner. Ghost nécessite MySQL. Utilisez 'MYSQL' ou 'MYSQL_8_0' pour des déploiements épinglés à une version. (par ex., 'MYSQL_8_0') |
| `db_name` | `"ghost"` | Yes | Nom de la base de données à créer dans l'instance Cloud SQL MySQL. Injecté dans l'application Ghost en tant que configuration du nom de la base de données. (par ex., 'ghost', 'ghost_prod') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |
| `db_user` | `"ghost"` | Yes | Nom d'utilisateur de la base de données créé pour l'application Ghost. Injecté dans l'application en tant que configuration de l'utilisateur de la base de données. (par ex., 'ghost', 'ghost_svc') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe généré (16–64). Le modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir *Points de vigilance*. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie un job automatisé de rotation des mots de passe de base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour prendre en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte. (par ex., 90) |

**`db_name`, `db_user` et `database_type` ne modifient rien.** Le texte de leur formulaire indique que le nom
et l'utilisateur sont injectés dans Ghost ; ce n'est pas le cas. La fondation crée toujours la base de données MySQL et
l'utilisateur avec des noms préfixés par le tenant dérivés du nom du service (les tirets deviennent des underscores) et
les injecte sous les noms `DB_NAME` et `DB_USER`, que le script de démarrage transmet à Ghost. Le moteur est
figé sur `MYSQL_8_0` par la configuration de Ghost ; le champ `database_type` n'est pas lu. Laissez tous
les trois sur leurs valeurs par défaut. (Le même comportement `db_name`/`db_user` a été constaté en direct sur WordPress.)
Les champs d'alias de variables d'environnement proposés par la fondation (`db_host_env_var_name` et similaires) ne figurent pas sur
le formulaire de Ghost, et Ghost n'en a pas besoin : le script de démarrage associe déjà les noms canoniques.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Apply {#step-2--apply-10}

**Update**. Ajoute le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service
dédiés au renouvellement (environ 4 minutes).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# The database and user the foundation really created
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep -v _schema
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"
```

Attendez-vous à une base de données et à un utilisateur nommés d'après le service (par exemple `ghost<tenant><hash>`), et non
`ghost`.

À présent, effectuez une rotation complète du mot de passe :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/ghost/api/admin/site/"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version de `ENABLED` dont la précédente est
`DISABLED`. *Vérifié sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md)), le Lab 12, et sur `Odoo_CloudRun` pour PostgreSQL ; non réexécuté sur Ghost.* Sur WordPress, le système de rotation a déployé une nouvelle révision pour le nouveau
mot de passe (une ligne `Step 4b: Rolling a new revision`) et le site est revenu en ligne après environ 36 secondes.
Ghost lit `DB_PASSWORD` une seule fois, au démarrage, et conserve un pool de connexions ouvertes, attendez-vous donc au
même comportement : si aucune ligne `Step 4b` n'apparaît, forcez vous-même une nouvelle révision avec
`gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --update-env-vars=ROTATION_CHECK="$(date +%s)"`,
puis connectez-vous à Ghost Admin et ouvrez une publication.

#### Pour aller plus loin {#explore-further-10}

- Le job `db-init` supprime et recrée l'utilisateur Ghost avec le mot de passe actuellement présent dans Secret
  Manager. Exécutez-le manuellement après une rotation
  (`gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`) et
  consultez son journal (`User created with privileges`) — la base de données et le secret restent synchronisés.
- À l'aide de Cloud SQL Studio, ouvrez la base de données Ghost en tant qu'utilisateur de service et exécutez
  `SELECT locked, acquired_at, released_at FROM migrations_lock;` — le verrou que le script de démarrage
  libère lorsqu'un démarrage précédent a été interrompu.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager alors que la base de données conserve l'ancien. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`** en espérant un autre moteur : le champ est ignoré, et Ghost
  6 ne prend en charge MySQL 8 qu'en production.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez les modifications. Le job de rotation, le répartiteur, le déclencheur et
le compte de service de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière
version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajoutez vos propres jobs ponctuels et récurrents autour de Ghost tout en conservant les jobs propres au module, `db-init` et `ghost-first-owner`.

**Vous allez :** enchaîner un job après `db-init` · ajouter un job nocturne qui indique la taille du répertoire de contenu de Ghost · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les utilisations courantes incluent les migrations de schémas de base de données, le chargement de données initiales et la configuration de Ghost. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply de Terraform. Exemple : [&#123; name = "db-migrate", image = "ghost:6.83.0", command = ["node", "-e", "require('./core/boot')"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le calendrier au format cron, les limites de ressources et des montages de volumes NFS ou GCS optionnels. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "newsletter-send", schedule = "0 9 * * 1", image = "ghost:6.83.0", command = ["node", "newsletter.js"] }]. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
initialization_jobs = [
  { # your job, chained after the module's db-init; mount_nfs mounts the share at nfs_mount_path
    name = "lab-marker", description = "Write a marker to the NFS share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u > /mnt/nfs/lab-marker.txt && echo 'lab init job ran' && cat /mnt/nfs/lab-marker.txt"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "content-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /mnt/nfs/content && ls /mnt/nfs/content"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Le socle fusionne votre liste avec les jobs du module **par nom**, de sorte que `db-init` et `ghost-first-owner` de Ghost sont conservés sans qu'il soit nécessaire de les réénoncer. Une entrée portant l'un de ces noms remplace ce job.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-content-size` et le déclencheur du planificateur (scheduler), et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-content-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-content-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-content-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the size, then Ghost's content sub-directories (images, themes, …)
```

Résultat attendu : les deux jobs d'initialisation ont réussi, `lab-marker` après `db-init` ; le planificateur est `ENABLED` avec votre expression cron ; et l'exécution manuelle journalise la taille du répertoire de contenu et de ses sous-répertoires.
*Vérifié sur `Odoo_CloudRun` et sur WordPress, la référence MySQL (voir le [lab WordPress](Wordpress_CloudRun.md)), Lab 13 ; non réexécuté sur Ghost.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Ajoutez `secret_env_vars` à un job pour lui transmettre un secret, car `db-init` reçoit le mot de passe de la base de données.

#### Points de vigilance {#watch-out-for-11}

- Nommer l'un de vos jobs `db-init` remplace le job de base de données de Ghost — la base de données et l'utilisateur ne seraient alors plus créés lors d'un déploiement initial. Nommer l'un d'eux `ghost-first-owner` remplace le job qui crée le propriétaire, et un nouveau site ne démarre pas sans propriétaire.
- Les jobs d'initialisation contournent le point d'entrée de l'image ; ce sont des conteneurs simples avec votre commande. Un job qui exécute l'image Ghost ne bénéficie d'aucune configuration de base de données ou de contenu du script de démarrage.
- N'écrivez pas dans `/mnt/nfs/content` depuis un job : le script de démarrage et l'image de base exigent que chaque fichier s'y trouvant appartienne à l'utilisateur `node`, sous peine de provoquer un échec au démarrage.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés ; `db-init` et `ghost-first-owner` ne sont pas affectés. Le fichier marqueur reste sur le partage ; il ne pèse que quelques octets.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajustez les sondes de Ghost en fonction de son temps de démarrage, ajoutez votre propre alerte de métrique et découvrez pourquoi ce module ne bénéficie d'aucun test de disponibilité (uptime check) tant qu'il passe à zéro.

**Vous allez :** inspecter et ajuster les sondes actives · ajouter une alerte sur le volume de requêtes · demander un test de disponibilité et constater qu'aucun n'est créé.
**Temps :** 20 min · **Coût :** faible · **Prérequis :** `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage (startup probe) de Cloud Run, qui détermine quand le conteneur Ghost est prêt à recevoir du trafic après son démarrage. Cloud Run n'acheminera pas de requêtes vers l'instance tant que cette sonde n'aura pas réussi. Ghost 6.x nécessite un initial_delay_seconds généreux en raison de la migration de la base de données et de la compilation des thèmes au premier démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 90, timeout_seconds = 10, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité (liveness probe) de Cloud Run, qui vérifie périodiquement si le conteneur Ghost en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité (uptime check) Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP vers l'application Ghost depuis plusieurs emplacements mondiaux. Déclenche une alerte si l'adresse devient inaccessible. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte de seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

Sur ce module, `startup_probe` et `liveness_probe` sont dynamiques (la configuration de Ghost les transmet au service) et ont toutes deux pour valeur par défaut `GET /`, la page d'accueil publique de Ghost, qui ne répond qu'une fois que Ghost a migré et s'est connecté à MySQL. La sonde de démarrage autorise 90 s + 10 × 10 s.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "ghost-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée votre règle d'alerte (ainsi que les règles de processeur et de mémoire, si elles ne sont pas déjà présentes) et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
```

Résultat attendu : la sonde de vivacité indique `periodSeconds: 60` ; une règle `$SERVICE-ghost-request-volume` ; et **aucun test de disponibilité**, même si vous en avez activé un. Le socle crée un test de disponibilité uniquement pour un service dont le minimum déployé est d'au moins une instance, et le minimum par défaut de ce module est 0 (Lab 4), donc `uptime_check_config` n'a aucun effet sur Ghost tant que vous ne définissez pas `min_instance_count = 1`. *Les modifications de sonde et la règle du test de disponibilité lisant le minimum déployé ont été vérifiées sur `Odoo_CloudRun` ; non réexécuté sur Ghost. Le fait que le minimum déployé de Ghost soit 0 par défaut est lu dans le code du module.*

#### Pour aller plus loin {#explore-further-12}

- Observez un démarrage à froid (cold start) : laissez le service inactif pendant 20 minutes, puis chronométrez `curl -s -o /dev/null -w "%{http_code} %{time_total}\n" "$GHOST_URL/"`. La première requête paie le démarrage de Ghost (pas de migrations après le premier déploiement).
- Modifiez `health_check_config` ou `startup_probe_config` (groupe 0) et observez qu'aucun changement n'intervient sur la révision — confirmant ainsi quels champs sont dynamiques.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas de sonde ou de moniteur externe vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte qu'un contrôle externe échouerait indéfiniment alors même que le service est sain.
- N'raccourcissez pas trop le délai de la sonde de démarrage en deçà de sa valeur par défaut : après chaque mise à niveau de version, Ghost exécute ses migrations avant que `/` ne réponde.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis et l'impact de la configuration d'un mot de passe.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **Non** | Active Redis comme backend de mise en cache pour Ghost. Lorsqu'elle est activée et qu'aucun redis_host n'est fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. Recommandé pour les déploiements de production afin d'améliorer les temps de chargement des pages et de réduire la charge de la base de données. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Ghost pour la mise en cache. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est vrai. Remplacez-la par un hôte Redis externe tel qu'une instance Memorystore (ex. : '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis écoute. Doit correspondre au port configuré sur l'instance Redis. Ghost l'utilise pour se connecter lors des opérations de cache (ex. : '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux (logs), mais une copie peut être stockée dans l'état Terraform ; restreignez donc l'accès à cet état. La définition d'une valeur MODIFIE également ce que le Socle injecte : tant que ce champ est vide, le Socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le Socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, et `REDIS_URL` — sous forme de référence secrète, avec `RAD_REDIS_PASSWORD`, `RAD_REDIS_USERNAME` et `RAD_REDIS_AUTH_REQUIRED`, lorsque le tenant dispose d'un mot de passe Redis ; sinon en clair |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` sous forme de référence secrète — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.
*Les variables injectées ont été vérifiées le `App_CloudRun` ; non réexécutées sur Ghost.*

**Ghost n'utilise pas ces variables.** Le formulaire décrit Redis comme "le backend de mise en cache de Ghost",
mais rien dans le module ne mappe `REDIS_*` dans la configuration de Ghost, et Ghost ne lit pas
`REDIS_HOST` ou `REDIS_URL` sous ces noms ; son cache reste dans la mémoire du processus. Désactiver
`enable_redis` supprime les variables et ne modifie en rien le comportement de Ghost. Connecter Ghost à Redis
nécessiterait les paramètres d'adaptateur de cache propres à Ghost, que ce module ne fournit pas.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; elles ne le modifient pas. Des valeurs erronées entraînent l'échec de connexion d'une application alors que le déploiement réussit.
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis — Ghost en fait partie. Ce paramètre n'est pas update-safe
  dans le formulaire uniquement parce qu'il peut modifier les ressources NFS requises par le déploiement ; avec le serveur
  NFS partagé, il supprime les variables d'environnement Redis et rien d'autre.

#### Rétablir {#revert-13}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` revient et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation détaillée des audits (audit logging) et demander un périmètre VPC-SC tout en vérifiant honnêtement si un tel périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties (outputs) du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier requiert `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation des audits ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsqu'elle est vraie, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, empêchant ainsi l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR pour le niveau d'accès réseau ; vide = découvrir les sous-réseaux du VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans les bloquer. Conservez `true` jusqu'à ce que les journaux soient propres. |
| `organization_id` | `""` | Oui | Identifiant numérique d'organisation (org ID) ; requis pour les projets nichés dans des dossiers. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal (log) affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit néanmoins.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties (outputs) du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*La journalisation des audits et le contournement de VPC-SC ont été vérifiés le `App_CloudRun` ; non réexécutés sur Ghost.*

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'Explorateur de journaux (Logs Explorer) — elle n'existe que lorsque la journalisation des audits est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors d'une première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Task 3 — Opérer et maintenir en état de marche (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les valeurs d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement (Lab 4). Par défaut, Ghost passe à zéro et s'exécute avec au plus une instance, car chaque instance exécuterait son propre planificateur pour les publications programmées et les newsletters. Dimensionnez l'instance avec `cpu_limit` et `memory_limit`. Une modification manuelle `gcloud` de la mise à l'échelle serait annulée lors du apply suivant.

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée, et Ghost migre la base de données lors de son premier démarrage. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données divergent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les init jobs ne s'exécutent à nouveau lors d'un **Update** que si la définition ou le script d'un job, ou l'image de l'application, a changé.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** à des fins d'inspection ou de maintenance. L'instance partagée dispose généralement uniquement d'une IP privée, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE` avec les tirets basculés en tirets bas, comme indiqué dans le Lab 12 ; mot de passe issu de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="<db-user>"` fonctionne également.

8. **Attention aux quotas régionaux.** N'utilisez jamais `gcloud run services update --scaling=0`, ce qui bloque définitivement le service à zéro instance tout en continuant à signaler `Ready`.

---

## Task 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Il ne crée aucun **test de disponibilité** pour Ghost tant que le service passe à zéro, ce qui est le cas par défaut (Lab 14) ; consultez plutôt Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — la page 404 de l'application, celle de Google (absence de `run.invoker` ou chemin géré par le front-end comme `/healthz`), ou la 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que l'init job s'est terminé. `Access denied for user` après un apply ayant modifié `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`.
- **Échec du job d'initialisation :** répertoriez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
- **Données manquantes après un redémarrage :** prouvez où l'application écrit grâce à une séquence écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après le apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour le journal du build en échec sous Cloud Build → History.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière active, une identité située en dehors de `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux au démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services continus (always-on) ; réduisez les autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Task 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les Cloud Run Jobs et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre, le serveur NFS partagé) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé (ainsi que tout secret de mot de passe SMTP) | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Les fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | L'enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization ou la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer intentionnellement |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Remarques spécifiques à Ghost pour les tâches 3 à 6 {#ghost-specific-notes-for-tasks-36}

- **Mise à niveau de Ghost.** Définissez `application_version` sur un tag exact `ghost` (Lab 3). L'image est reconstruite et Ghost migre la base de données lors du premier démarrage de la nouvelle révision. Effectuez d'abord une sauvegarde (Lab 7) : rétrograder (rollback) la révision n'annule pas une migration.
- **"This site has no owner yet" dans le journal.** Ghost ne démarre pas sur une base de données sans propriétaire. Lisez le journal du job `$SERVICE-ghost-first-owner`, relancez-le avec `gcloud run jobs execute`, puis redéployez.
- **Boucle de plantage sur "Migration lock was never released".** Un démarrage interrompu (un apply qui a été annulé, une suppression pour dépassement de mémoire / out-of-memory) peut laisser la ligne `migrations_lock` de Ghost verrouillée. Le script de démarrage libère un verrou âgé de plus de deux minutes avant que Ghost ne démarre, de sorte qu'une nouvelle révision récupère normalement d'elle-même ; recherchez `Released a stale migration lock if one was held` dans le journal. S'il boucle toujours, vérifiez que le script a pu atteindre la base de données (`Could not reach the database to
  check the migration lock`).
- **Images cassées après un redémarrage.** Les fichiers téléversés ne se trouvent sur NFS que si `enable_nfs = true` est actif ; vérifiez `paths__contentPath` (Tâche 2) et la séquence écriture-redémarrage-lecture du Lab 11.
- **Répertoire de contenu ininscriptible.** `… is not writable by the 'node' user` dans le journal signifie que le partage NFS a refusé l'utilisateur `node` (uid 1000) ; Ghost ne démarre pas tant que le répertoire sous `nfs_mount_path` ne lui est pas accessible en écriture.
- **La connexion demande un code qui n'arrive jamais.** Si `SMTP_HOST` est défini, Ghost envoie un code par e-mail à chaque connexion depuis un navigateur qu'il ne connaît pas. Vérifiez les paramètres SMTP (Lab 6) et assurez-vous que l'adresse du membre du personnel est une adresse que vous consultez. Sans serveur de mail, le module désactive le code.
- **Les liens pointent vers le mauvais hôte.** Ghost écrit son `url` dans les liens et les images ; il s'agit de l'adresse de numéro de projet `run.app` à moins que vous ne définissiez `url` (Lab 10).
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données et les buckets (`force_destroy`) ; le répertoire de contenu de Ghost sur le serveur NFS partagé ne fait pas partie des ressources du module. Exportez d'abord (Lab 7) si vous avez besoin du site.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Elles ne s'affichent jamais sur le formulaire ; c'est la plateforme qui les définit.

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. Ne pas modifier, sauf en cas de personnalisation du module (ex. : « Ghost : Déployer la plateforme de publication Ghost sur Google Cloud Run avec MySQL 8.0 géré, le stockage de contenu GCS Fuse et une mise en cache optimisée. »). |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement (ex. 'https://docs.radmodules.dev/docs/modules/Ghost_CloudRun'). |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste des autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement (ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'humain pour l'UI de confirmation de déploiement) pour déterminer quels bascules create_* de Services_GCP doivent être activées lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le parcours de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient. Le passage à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste des services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement (ex. ["Cloud Run", "Cloud SQL (MySQL 8.0)", "Artifact Registry"]). |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement (ex. 100). |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si activé (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il soit répertorié publiquement dans le catalogue ; false le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | E-mail du compte de service à emprunter (impersonation) lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas d'autorisations directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application de la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour le verrouillage strict. Utilisé uniquement lorsque enable_binary_authorization est à true et que Services_GCP n'a pas préconfiguré la politique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Yes | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions desservant activement du trafic ne sont jamais supprimées. Définissez sur 0 pour désactiver le nettoyage (ex. 7). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Yes | Conteneurs SIDECAR intégrés au pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole autre que HTTP/loopback que la communication de service à service Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont le startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 &#125;]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_build_config` | voir `variables.tf` | Yes | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `db_password_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Yes | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Yes | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30) secondes. |
| `job_execution_wait_timeout` | `900` | Yes | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer rapidement l'apply au lieu de se figer jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins sur le produit du délai d'expiration de la tâche du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Yes | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'elle est appelée à partir d'un module wrapper, et non directement de cette variable. La définition de cette variable lors d'un déploiement autonome de App_CloudRun n'a aucun effet. |
| `network_name` | `""` | Yes | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'elle est appelée à partir d'un module wrapper, et non directement de cette variable. La définition de cette variable lors d'un déploiement autonome de App_CloudRun n'a aucun effet. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'utiliser la découverte. |
| `startup_probe_config` | voir `variables.tf` | Yes | Porte d'accès avant qu'une instance ne reçoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

Sur Ghost, le wrapper ne transmet que ces éléments du tableau ci-dessus : les champs de métadonnées en haut (à l'exception de `shared_users`, que la plateforme impose elle-même), `resource_creator_identity`, `impersonation_service_account`, les cinq alias `db_*_env_var_name` et `backup_file`. Toutes les autres variables présentées ici sont déclarées mais jamais utilisées — leur modification n'a aucun effet.

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de labels de coûts, et exécution de Ghost sous son propre compte de service pour qu'aucune autre application ne puisse lire le mot de passe de sa base de données |
| Lab 3 — Identité de l'application | Modification de la description du service, passage de `application_version` à une version plus récente de Ghost, et suivi de la nouvelle image et de la révision produite |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement du processeur et de la mémoire, maintien d'une instance chaude et explication de la raison pour laquelle Ghost ne s'exécute qu'en un seul exemplaire au maximum, et répartition du trafic entre les révisions |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout de la connexion Google devant l'interface d'administration de Ghost et le site |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation du déplacement automatique d'une variable nommée selon un identifiant vers Secret Manager, et ajout de labels et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammation de la sauvegarde de la base de données, exécution d'une sauvegarde à la demande, vérification qu'elle contient à la fois la base de données et le contenu de Ghost, et parcours de sa restauration |
| Lab 8 — CI/CD et intégration GitHub | Activation de l'autorisation binaire et lecture de la politique associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparation de scripts SQL ordonnés dans un bucket et exécution de ceux-ci par le module sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Protection de Ghost par un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé, et déplacement du stockage `url` de Ghost avec celui-ci |
| Lab 11 — Cloud Storage et NFS | Ajout de buckets et d'un montage GCS Fuse, et vérification qu'une image importée survit à un redémarrage |
| Lab 12 — Backend de base de données | Recherche de la base de données et des identifiants de Ghost, et exécution de bout en bout d'une rotation automatique des mots de passe |
| Lab 13 — Jobs et tâches planifiées | Ajout de votre propre job d'initialisation enchaîné et d'un job planifié qui rapporte la taille du répertoire de contenu de Ghost |
| Lab 14 — Observabilité et santé | Ajustement des sondes de Ghost, ajout d'une politique d'alerte personnalisée et explication de l'absence de création de test de disponibilité |
| Lab 21 — Cache Redis | Observation des variables Redis injectées par le module, et confirmation que Ghost ne les utilise pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activation de la journalisation d'audit détaillée, tentative de mise en place d'un périmètre VPC-SC et vérification de sa création effective |
