---
title: "Emby on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Emby sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---

# Emby on Cloud Run — Guide de lab {#emby-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Emby_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 45 minutes, principalement consacré à l'attente du build de l'image et au premier démarrage lent d'Emby ; chaque lab thématique 5 à 30 minutes ; l'ensemble des labs de bout en bout environ 5 à 6 heures.

Emby est un serveur multimédia auto-hébergé qui diffuse vos propres films, séries, musiques et photos vers les navigateurs et les applications Emby. Le module **Emby on Cloud Run** construit une petite image conteneur wrapper avec Cloud Build (`FROM emby/embyserver:<tag>`, ainsi qu'un script de démarrage qui crée l'administrateur sur un nouveau site ; le tag est extrait de `application_version` ; la valeur par défaut `latest` pointe vers la version épinglée `4.10.0.15`) et l'exécute en tant que service Cloud Run v2 (gen2, 1 vCPU / 1 Gio, processeur basé sur les requêtes) écoutant sur le port **8096**, avec exactement une seule instance (`min_instance_count = max_instance_count = 1`). Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`) ni de Redis : Emby conserve ses utilisateurs, ses bibliothèques et ses paramètres dans ses propres bases de données SQLite sous `/config` (`EMBY_CONFIG_DIR=/config`), et le module maintient `/config` sur le **disque partagé** (NFS), dans son propre dossier, `/share/$SERVICE`. Il s'agit d'un wrapper léger : les éléments spécifiques à d'Emby (le Dockerfile du wrapper, les paramètres de stockage, la variable `EMBY_CONFIG_DIR`, les sondes, le mot de passe de l'administrateur et un secret de clé API optionnel) proviennent de la configuration partagée de l'application Emby, et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_CloudRun.

> **Le comportement par défaut est privé.** `ingress_settings` utilise par défaut **`internal`**, de sorte que l'URL `run.app` ne répond qu'aux appels provenant de l'intérieur du VPC ; depuis Internet, elle renvoie une erreur 404. Cela reflète le module Jellyfin (Jellyfin étant un fork d'Emby). La tâche 2 montre comment l'ouvrir, et le module refuse `ingress_settings = "all"` à moins que `enable_api_key = true` ne soit défini lors de la même mise à jour.

> **SQLite sur le disque partagé.** Sur Cloud Run, le disque partagé ne dispose pas de verrouillage de fichiers, sur lequel SQLite s'appuie. Le module exécute donc exactement une seule instance (`max_instance_count = 1`), et un petit conteneur supplémentaire, `rad-one-owner`, garantit qu'un seul conteneur à la fois utilise les données, y compris lors d'une mise à jour. Aucune bibliothèque de grande taille n'a jamais été testée sur cette architecture. Considérez la variante Cloud Run comme adaptée à un usage léger ; la variante GKE permet de placer `/config` sur un disque persistant.

> **Un site créé avant que le disque partagé ne devienne la valeur par défaut** conserve `/config` dans le bucket `gcs-$SERVICE-storage`, monté avec GCS Fuse, indépendamment de ce que indique `enable_nfs`. Les étapes ci-dessous sont rédigées pour un nouveau site ; pour l'ancien type, consultez la section 2 C du [guide Emby_CloudRun](../modules/Emby_CloudRun.md).

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités multimédias d'Emby. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie un socle de base, puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez un socle avec les valeurs par défaut, vérifiez-le depuis l'intérieur de Google Cloud, puis ouvrez-le et connectez-vous en tant qu'administrateur. Tout le monde réalise cette étape.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière. Deux groupes (SQL personnalisé, base de données) n'ont aucune action à réaliser car il n'y a pas de base de données ; leurs labs expliquent pourquoi et présentent les mécanismes de protection. Le groupe de sauvegarde sauvegarde le dossier d'Emby sur le disque partagé au lieu d'une base de données.
- **Partie 3 — Exploitation, observabilité, dépannage, suppression (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape a été exécutée sur celui-ci, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Emby avec les valeurs par défaut, confirmer qu'il est sain derrière un trafic d'entrée interne, puis l'ouvrir et se connecter | 30–45 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des labels de coût, et exécuter Emby sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/description de l'application, épingler `application_version`, tracer la nouvelle image et la nouvelle révision, et comprendre ce qu'est réellement la clé API optionnelle | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire pour le transcodage, comprendre pourquoi Emby s'exécute avec exactement une seule instance, et ajouter un label au service | 20–30 min | Faible (l'instance est déjà active en permanence) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Basculer Emby entre trafic d'entrée interne et public (et la règle de clé API qui le contrôle), et placer la connexion Google en amont | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et issues de Secret Manager, observer une variable nommée avec un identifiant de type secret être déplacée automatiquement vers Secret Manager, et étiqueter/annoter le service | 20–30 min | Non | Créer un secret (présenté) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Découvrir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, et comment effectuer vous-même une copie des données `/config` d'Emby | 10 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique associée ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'une application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Emby, qui ne possède pas de base de données SQL | 5 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Emby derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Relire le montage `/config`, ajouter un bucket multimédia monté à côté en tant que dossier de bibliothèque, et prouver que les données survivent à une nouvelle révision | 30 min | Faible (stockage multimédia) | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration "sans base de données" d'Emby et les vérifications au moment de la planification (plan) qui garantissent sa cohérence | 10 min | Non | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui indique la taille du point de montage `/config` | 25 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de démarrage TCP et de vivacité HTTP d'Emby, identifier les champs de sonde actifs, et ajouter un test de disponibilité ainsi qu'une alerte personnalisée | 20 min | Faible | Aucun |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer les journaux d'audit détaillés et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Emby depuis la plateforme RAD, confirmer qu'il est sain alors qu'il est encore privé, l'ouvrir, vous connecter et localiser chaque ressource qu'il provisionne.
- Expliquer où Emby conserve ses données sur Cloud Run, où vos fichiers multimédias peuvent résider et ce que protège le paramètre d'instance unique.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployé.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable : la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** [Get verification code], d'exécuter les commandes affichées en tant que Propriétaire du projet, puis de cliquer sur **Vérifier** [Verify]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé (Update with advanced mode).** Sur la page **Déploiements** (**Deployments**), ouvrez votre déploiement, cliquez sur **Mettre à jour** (**Update**), cochez **Activer le mode avancé** (**Enable advanced mode**) pour afficher tous les groupes, modifiez les entrées indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms des variables.
- **Mise à jour sécurisée ou non.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** déclenche un avertissement indiquant que le changement peut détruire ou remplacer des ressources, par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez le chapitre *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Appliquer la sécurité des mises à jour** (**Enforce Update Safe**) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs, trafic public sans clé API). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié : c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis **Rétablir** (**Revert**) avant de commencer le lab suivant, sauf si un lab indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; veillez donc à répéter vos propres entrées précédentes ainsi que les valeurs par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous attribuez le même nom à une nouvelle entrée.
- **Vérifier en relisant l'objet déployé.** Un apply réussi indique seulement que Terraform s'est terminé. Chaque étape de *Vérification* (*Verify*) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'endpoint. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement mais n'avaient aucun effet ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne s'affichent jamais sur le formulaire** : elles sont définies par la plateforme ou par un module conteneur (wrapper). Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **Emby (Cloud Run)** dans la liste des **Modules de la plateforme** (**Platform Modules**), et choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Déployer le module** (**Deploy Module**). Examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirmer** [Confirm]). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme s'assure que le disque partagé du tenant existe, construit l'image conteneur avec Cloud Build (`FROM emby/embyserver:4.10.0.15` pour le composant `latest` par défaut) et démarre le service avec son dossier sur le disque partagé monté sur `/config`. Il n'y a pas de base de données ni de job d'initialisation ; le seul secret est le mot de passe généré de l'administrateur (la clé API est désactivée). Le premier démarrage d'Emby est lent — la sonde de démarrage (startup probe) autorise jusqu'à environ dix minutes (Lab 14) — de sorte qu'un premier déploiement prend généralement **15 à 25 minutes**.

3. Lorsqu'il est terminé, découvrez les ressources à l'aide de filtres agnostiques par rapport aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~emby" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 1 Gio, processeur basé sur les requêtes, exactement une instance, gen2, trafic d'entrée **interne** (**internal**), pas de base de données (`database_type = "NONE"`, `enable_cloudsql_volume = false`), pas de Redis (`enable_redis = false` est fixe dans le wrapper), le disque partagé monté sur `/config` (`enable_nfs = true`) et deux buckets : `gcs-$SERVICE-storage`, qui reste vide sur un site utilisant le disque partagé (laissez-le ainsi), et `gcs-$SERVICE-backups` (toujours créé par le socle).

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex., prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé, du côté de la plateforme.** Avec un trafic d'entrée interne, vous ne pouvez pas atteindre Emby depuis votre poste de travail, lisez donc plutôt l'état de la révision :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(status.conditions[0].type,status.conditions[0].status,status.latestReadyRevisionName)"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -i "entry points"
   curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
   ```

   Attendez-vous à `Ready True <revision>`, une ligne de log `All entry points have started`, et depuis votre poste de travail `<title>404 Page not found</title>` — le rejet par le trafic d'entrée interne, et non une erreur.
*La ligne de log et l'erreur 404 externe ont été observées sur un déploiement antérieur (septembre 2026).*

2. Vérifiez ce que la configuration de démarrage a fourni à Emby :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'] in ('EMBY_CONFIG_DIR','EMBY_API_KEY','PORT','DB_HOST')}); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); print(c['ports'])"
   ```

Attendu : `EMBY_CONFIG_DIR = /config`, un espace `DB_HOST` vide (il n'y a pas de base de données Cloud SQL), pas de `EMBY_API_KEY` (la clé est désactivée), pas de `PORT` (Cloud Run le définit lui-même), un volume monté sur `/config` et le port du conteneur `8096`. Le deuxième conteneur de la révision, `rad-one-owner`, est le verrou décrit en haut de ce lab.

3. **Ouvrir Emby.** Le module refuse le trafic d'entrée public à moins que la clé API optionnelle ne soit générée lors de la même mise à jour, configurez donc les deux via **Mettre à jour** (**Update**) (mode avancé) :

   ```hcl
   ingress_settings = "all"
   enable_api_key   = true     # required by the module's plan-time rule for ingress "all"
   ```

   Après l'apply (une nouvelle révision, environ 3 à 5 minutes) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 302 (to the web client)
   ```

   *Le code 302 sur `/` est ce que reçoit la sonde de vivacité du module (enregistrée dans la description de `liveness_probe`) ; l'ouverture du trafic d'entrée ne faisait partie d'aucun des enregistrements d'Emby — la modification du trafic d'entrée elle-même est vérifiée sur `App_CloudRun`.*

4. **Se connecter.** Le module a déjà créé l'administrateur `admin`, de sorte que personne d'autre ne peut s'approprier le serveur. Lisez son mot de passe (le nom du secret est également la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~emby AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur, connectez-vous et modifiez le mot de passe dans vos paramètres utilisateur. Pour permettre uniquement à certains comptes Google d'accéder à la page de connexion, placez IAP en amont (Lab 5).

5. Vérifiez où réside l'état du serveur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "mountPath|nfs:|server:|path: /share|bucketName"
   ```

   Attendez-vous à un volume NFS (le disque partagé, chemin `/share/$SERVICE`) monté sur `/config`, et aucun `bucketName`. Les bases de données SQLite d'Emby (`library.db`, `users.db`, `authentication.db`, `activitylog.db`) se trouvent dans ce dossier. Le Lab 13 ajoute un job qui les liste. *Lu à partir du code ; non exécuté sur Emby.*

Ce que la baseline a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export
gcloud secrets list --project="$PROJECT" --filter="name~emby" --format="value(name.basename())"                                    # the API key once step 3 is applied
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Attendez-vous à un job, la sauvegarde des fichiers `$SERVICE-files-export` (Lab 7), un secret se terminant par `-emby-admin-password`, un autre se terminant par `-emby-api-key` uniquement après l'étape 3, et les deux buckets listés ci-dessus. Emby ne contient pas encore de médias : le Lab 11 ajoute un bucket pour les stocker et le monte en tant que dossier de bibliothèque.

Les labs pratiques ci-dessous supposent que vous avez **conservé l'étape 3** (trafic d'entrée public activé avec la clé API). Si vous êtes revenu au trafic d'entrée interne, les vérifications `curl` qu'ils contiennent renverront l'erreur 404 du trafic d'entrée à la place.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter Emby sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la barrière optionnelle basée sur IAM Deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le seul propriétaire d'un projet ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources. (par ex., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et traits d'union) au lieu du compte partagé cloudrun-sa-&lt;tenant> du tenant. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (IAM deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet à ces ressources. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et de roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources protégées de cette application lorsque fence_enabled est activé : celui ou celle qui le déploie, et les administrateurs de secours (break-glass). (par ex., ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "media" } # lowercase keys/values
dedicated_service_account_id = "emby-lab-sa"             # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes et à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: emby-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~emby-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Emby still works under the new identity (the revision is Ready with /config mounted)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(status.conditions[0].status)"                        # True
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"               # 302 with public ingress (Task 2 step 3)
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de chaque application du tenant ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la politique IAM du bucket de stockage pour voir l'attribution par bucket : `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-storage"`. Si vous avez activé la clé API (Tâche 2), son secret est également accordé au nouveau compte : `gcloud secrets list --project="$PROJECT" --filter="name~emby-api-key"`, puis `get-iam-policy` sur celui-ci.
- **Barrière (visite guidée en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les autorisations de l'identité qui effectue le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération lors d'une période creuse. Le fait de vider ce champ ramène Emby sur le compte partagé. La nouvelle identité a également besoin d'un accès en lecture à son propre service pour le verrou `rad-one-owner` ; le socle le lui accorde avant la mise à jour.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est limité à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` constituent de véritables attributions IAM sur le projet, et pas seulement des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par le apply.

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la barrière n'a pas non plus été testée ici (elle nécessite des rôles d'organisation) ; non réexécuté sur Emby.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre la montée en version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"emby"` | **No** | Identifiant interne du service Emby. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre, 1 à 20 caractères alphanumériques minuscules ou traits d'union. (par ex., 'emby', 'emby-prod') |
| `application_display_name` | `"Emby Media Server"` | Yes | Nom explicite affiché dans l'interface utilisateur de la plateforme et dans la console Cloud Run. (par ex., 'Emby Media Server') |
| `description` | see `variables.tf` | Yes | Brève description de l'objectif du déploiement. (par ex., 'Emby self-hosted media server for movies, TV, and music') |
| `application_version` | `"latest"` | Yes | Tag de version de l'image Docker d'Emby. Utilisez 'latest' pour la version la plus récente, ou épinglez une version spécifique. (par ex., 'latest', 'v1.9.0') |
| `enable_api_key` | `false` | **No** | Génère une clé API aléatoire et la stocke dans Secret Manager pour un accès programmatique à l'API REST d'Emby. Recommandé pour tout déploiement accessible en dehors du VPC du service. L'authentification principale reste le compte administrateur ; les clés API peuvent également être créées et révoquées dans l'application sous Dashboard → API Keys. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Emby (lab)"                     # free text
description              = "Emby lab deployment"            # becomes the Cloud Run service description
application_version      = "<an exact emby/embyserver tag>"  # default "latest" builds 4.10.0.15
```

**Ce que font les champs Emby de ce groupe :**

- `application_display_name` est le nom affiché sur la plateforme et sur le tableau de bord de surveillance.
- `description` est transmis à la configuration de l'application Emby, et le socle l'utilise comme description du service Cloud Run.
- `application_version` est le tag `emby/embyserver` avec lequel l'image de l'enveloppe (wrapper) est buildée `FROM`. Il est transmis comme argument de build `EMBY_VERSION` (et non `APP_VERSION`, que le socle définit lui-même). La valeur `latest` est traduite vers le tag épinglé `4.10.0.15`, de sorte que le build par défaut est reproductible ; toute autre valeur est utilisée tel quel comme tag. Les tags d'Emby sont des versions en quatre parties telles que `4.10.0.15` — le `'v1.9.0'` dans l'exemple du champ n'est pas un tag Emby.
- `enable_api_key` génère une valeur aléatoire de 32 caractères, la stocke dans Secret Manager sous le nom `secret-<prefix>-emby-api-key` (un réplica géré par l'utilisateur dans votre région) et l'injecte dans le conteneur sous la forme `EMBY_API_KEY`. **Emby lui-même ne lit pas `EMBY_API_KEY`** : le propre commentaire de la configuration d'Emby indique que la valeur est générée pour les opérateurs qui souhaitent un identifiant stable, adossé à Secret Manager, à fournir aux clients de l'API, et Emby n'accepte que les clés API qu'il a lui-même émises (**Dashboard → API Keys**). La clé ne protège donc rien par elle-même — ni le tableau de bord, ni l'API REST. Son effet pratique est que la règle au moment du plan du module vous permet de définir `ingress_settings = "all"` uniquement lorsqu'elle est activée (Lab 5).

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. Un changement de version lance un build **Cloud Build** de l'image de l'enveloppe (quelques minutes) et crée une nouvelle révision ; la description met à jour le service sur place. Les bases de données et les paramètres d'Emby se trouvent sur le disque partagé (`/config`), et non dans le conteneur, de sorte qu'une nouvelle révision les conserve.
génère une nouvelle révision.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# Emby lab deployment   …/emby:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The API key (when enable_api_key = true): a secret, delivered by reference
gcloud secrets list --project="$PROJECT" --filter="name~emby-api-key" --format="value(name.basename())"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 EMBY_API_KEY   # valueFrom.secretKeyRef
```

Connectez-vous ensuite en tant qu'administrateur de la Tâche 2 : cela fonctionne toujours sur la nouvelle révision, car les bases de données d'Emby se trouvent sur le disque partagé. *Montée en version, build et nouvelle révision vérifiés sur `App_CloudRun` ; non réexécuté sur Emby.*

#### Pour aller plus loin {#explore-further-1}

- Comparez le condensé (digest) de l'image avant et après : l'enveloppe n'ajoute que deux scripts de démarrage à l'image amont (upstream), le build est donc court.
- Lisez la clé une fois (`gcloud secrets versions access latest --secret=<the secret> --project="$PROJECT"`) et testez-la sur l'API d'Emby : Emby ne l'acceptera pas tant que vous ne l'aurez pas enregistrée dans **Dashboard → API Keys**. *Non testé ici.*

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Les deux sont intégrés dans chaque nom de ressource ; une modification crée un tout nouveau service, des buckets, des secrets et un dossier vide sur le disque partagé, et rend orphelins ou détruit les anciens — y compris `/share/$SERVICE`, qui contient les bases de données d'Emby.
- `application_name` plus `tenant_id` doivent respecter la limite de 63 caractères pour les noms — une vérification au moment du plan rejette les noms trop longs.
- Un tag qui n'existe pas fait échouer l'étape Cloud Build ; le service conserve sa révision précédente.
- Revenir à un `application_version` plus ancien après une mise à niveau n'a pas été testé ; Emby a pu mettre à niveau ses bases de données. Faites une copie avant de modifier les versions (Lab 7).
- `enable_api_key = false` alors que `ingress_settings = "all"` fait échouer le plan (Lab 5).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Emby Media Server"
description              = "Emby — self-hosted media server for streaming your movies, TV shows, music, and photos"
application_version      = "latest"
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le conteneur d'Emby pour la lecture et le transcodage, comprendre pourquoi il s'exécute avec exactement une instance chaude, et voir quels changements de runtime placeraient deux rédacteurs sur ses fichiers SQLite.

**Vous allez :** augmenter le CPU/la mémoire et le délai d'expiration des requêtes · étiqueter et annoter le service · découvrir pourquoi `max_instance_count`, `traffic_split` et la mise à l'échelle à zéro (scale-to-zero) sont laissés de côté sur ce module.
**Durée :** 20 à 30 min · **Coût :** faible — la base conserve déjà une instance chaude (`min_instance_count = 1`) ; plus de CPU/mémoire augmente son prix · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Emby. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (par ex., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Emby met en cache les métadonnées, les illustrations et le tampon de transcodage en mémoire ; dimensionnez cette valeur en fonction de votre bibliothèque et de vos flux simultanés. (par ex., '1Gi', '4Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. Définissez sur 1 ou plus pour éviter les démarrages à froid et les délais de rechargement de bibliothèque en cours de lecture. (par ex., 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le CPU entre les requêtes (facturation basée sur l'instance). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Par défaut `false` : CPU uniquement lorsqu'une requête est servie, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Pour une instance Emby unique, maintenez à 1 pour la cohérence des données. (par ex., 1) Au maximum un conteneur s'exécute, même avec une valeur plus élevée. |
| `container_port` | `8096` | Oui | Port TCP sur lequel le conteneur Emby écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. Par défaut 8096 (port web/API d'Emby). (par ex., 8096) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant de renvoyer une erreur 504 (délai d'attente dépassé). Plage valide : 0–3600. (par ex., 300) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource du service Cloud Run. (par ex., &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource du service Cloud Run. (par ex., &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur Emby dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit l'attribution du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard (valeur par défaut d'Emby), ou 'h2c' pour HTTP/2 en texte clair. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — Emby n'a pas de base de données Cloud SQL. |

**Pourquoi les valeurs par défaut sont ce qu'elles sont.** 1 vCPU / 1 Gio est la valeur par défaut du module ; la description de la mémoire indique de la dimensionner selon votre bibliothèque et vos flux simultanés. `min_instance_count = 1` évite le démarrage à froid lent d'Emby (plusieurs minutes, Lab 14). `max_instance_count = 1` est le paramètre important : les bases de données d'Emby sont des fichiers SQLite sur le disque partagé à `/config`, qui ne dispose pas de verrous de fichiers sur Cloud Run. Une deuxième instance constituerait donc un second rédacteur non coordonné sur les mêmes fichiers. Le conteneur `rad-one-owner` fait respecter cette règle : au maximum un conteneur détient les données, quels que soient les paramètres d'instance. Le module n'expose pas `cpu_always_allocated`, la valeur par défaut du socle s'applique donc : le CPU n'est alloué que lorsqu'une requête est en cours de traitement. Une session de streaming ou de transcodage est une requête, elle obtient donc du CPU ; le travail en arrière-plan d'Emby (analyses de bibliothèque planifiées, téléchargements de métadonnées) est ralenti entre les requêtes. L'impact de ce choix n'a pas été mesuré. Il n'y a pas de GPU sur Cloud Run, tout transcodage est donc un transcodage logiciel sur ces vCPU.

#### Étape 1 — Configurer {#step-1--configure-2}

Modifiez uniquement les paramètres qui n'ajoutent pas de rédacteur :

```hcl
cpu_limit           = "2000m"
memory_limit        = "2Gi"
timeout_seconds     = 900                    # long-lived streaming requests
service_labels      = { tier = "media" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Une nouvelle révision est créée (les ressources, étiquettes et annotations font partie du modèle). Les données sur le disque partagé ne sont pas touchées. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'true'` (CPU basé sur les requêtes), `execution-environment: gen2`, `timeoutSeconds: 900`, ainsi que votre étiquette et votre annotation. *Vérifié sur `App_CloudRun` ; non réexécuté sur Emby.*

#### Explorer plus loin {#explore-further-2}

- **Lisez, sans les modifier, les paramètres du nombre de rédacteurs.** `traffic_split` enverrait une partie du trafic vers une ancienne révision, mais un seul conteneur à la fois peut utiliser `/config` : ne divisez pas les visiteurs entre deux versions. `max_instance_count = 2` n'ajoute rien : le socle autorise toujours un conteneur pour une application dotée d'un fichier de base de données.
- `min_instance_count = 0` se réduit à zéro après environ 15 minutes d'inactivité. Les données restent sur le disque partagé, rien n'est donc perdu, mais la visite suivante subit un démarrage à froid, et le test de disponibilité du Lab 14 n'est alors pas créé. *Code uniquement.*
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester `8096`, le port sur lequel l'image d'Emby écoute ; les deux sondes appellent ce port. N'ajoutez pas de variable d'environnement `PORT` (Lab 6).
- `execution_environment = "gen1"` ne prend pas en charge le disque partagé (NFS) ni les volumes GCS Fuse ; conservez `gen2`.
- `cloudsql_volume_mount_path` et `container_protocol` n'ont aucun effet ici (pas de base de données ; Emby parle HTTP/1.1).
- `timeout_seconds` limite une requête unique. Un film long diffusé en continu en une seule requête peut être coupé à la limite ; les clients Emby récupèrent normalement les médias par plages, mais cela n'a pas été mesuré.
- Cloud Run démarre le nouveau conteneur avant d'arrêter l'ancien. Le verrou `rad-one-owner` permet au nouvel Emby de démarrer uniquement lorsque l'ancien s'est arrêté, de sorte qu'Emby est inaccessible pendant un bref instant à chaque mise à jour. Évitez les analyses de bibliothèque et la lecture pendant qu'une mise à jour se déploie.

#### Revenir en arrière {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
timeout_seconds     = 300
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` d'Emby, comprendre la règle qui lie l'ingress public à la clé d'API, et exiger une connexion Google avant que quiconque n'accède à Emby.

**Vous allez :** basculer entre l'ingress interne et public et observer les différents codes 404 · voir le plan refuser l'ingress public sans `enable_api_key` · choisir un mode d'égresse · lire (ou appliquer) IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/égresse) ; +15 min pour IAP · **Coût :** nul · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"internal"` | Oui | Détermine quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'internal' pour un accès VPC uniquement (recommandé pour un serveur multimédia privé), 'all' pour un accès Internet public, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Détermine quel trafic sortant est acheminé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918, ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP. (par ex., ['group:engineering@example.com']) |

**La règle d'Emby.** `Emby_CloudRun/validation.tf` refuse `ingress_settings = "all"` sauf si `enable_api_key = true` est présent, avec le message indiquant que l'accès public sans cela *"expose l'API REST et le tableau de bord d'Emby sans authentification"*. Considérez cela comme un ralentisseur délibéré, et non comme une protection : la clé générée n'est pas enregistrée auprès d'Emby (Lab 3), et c'est la propre authentification d'Emby qui protège le tableau de bord. La règle ne s'applique pas à `internal-and-cloud-load-balancing`, que le Lab 10 utilise.

#### Étape 1 — Configurer {#step-1--configure-3}

Partez de l'état de la Tâche 2 (ingress public, clé activée) et revenez au mode privé :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers (the module default)
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Soumettez maintenant `ingress_settings = "all"` avec `enable_api_key = false` et lisez l'erreur du plan — la règle d'Emby ci-dessus ; rien ne change. Définissez ensuite `ingress_settings = "all"` avec `enable_api_key = true` et confirmez que `/` renvoie à nouveau 302. *Modes d'ingress vérifiés sur `App_CloudRun` ; le code 404 externe en ingress interne a été observé sur Emby en septembre 2026 ; la règle d'Emby est lue à partir du code, non exécutée.*

#### Explorer plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion d'Emby. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` affiche l'agent de service IAP comme invoqueur et aucun `allUsers`. IAP empêche quiconque d'autre d'accéder à la page de connexion d'Emby.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : activer IAP supprime l'accès public lors de la même application, de sorte qu'un échec ultérieur laisserait Emby accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants d'Emby (téléchargements de métadonnées et d'illustrations) via Cloud NAT. Vérifiez que la révision reste à l'état Ready (Prêt).

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invoqueur manquante ; la propre réponse d'Emby = mauvais chemin d'accès. Une liaison d'invoqueur `allUsers` manquante provoque l'erreur "toutes les routes renvoient 404, zéro journal" — vérifiez `get-iam-policy` avant de suspecter Emby.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du Lab 10.
- IAP ajoute une étape de connexion en amont d'Emby ; Emby demande toujours sa propre connexion en aval. Les applications TV et mobiles d'Emby ne peuvent pas finaliser une connexion IAP, elles cessent donc de fonctionner tant qu'IAP est activé. *Non testé ici.*

#### Revenir en arrière {#revert-3}

```hcl
ingress_settings      = "all"         # the state the other labs assume (Task 2); "internal" is the module default
enable_api_key        = true          # required while ingress is "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP rétablit la liaison d'invoqueur public.

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en texte clair nommée comme un identifiant en un secret · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run. (ex. &#123; EMBY_PublishedServerUrl = "https://emby.example.com" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) dans Secret Manager et l'injecte sous forme de secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. Permet la fin de la réplication globale de Secret Manager. Plage valide : 0–300. (ex. 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation pour les secrets gérés par Secret Manager. (ex. '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service va référencer (un réplica géré par l'utilisateur dans votre région, ce qui respecte les règles d'organisation limitant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non réexécuté sur Emby.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification ; rien n'est mis en rotation (Emby n'a pas de mot de passe de base de données à faire pivoter — Lab 12).
- **Ne remplacez pas `EMBY_CONFIG_DIR`** ici, sauf intention explicite : le module la définit sur `/config`, le point de montage du disque partagé, afin que les bases de données, métadonnées et extensions d'Emby y soient stockées. Une entrée `environment_variables` portant ce nom l'emporte sur la valeur du module, et un chemin hors de `/config` place l'état d'Emby sur le disque éphémère du conteneur.
- `EMBY_API_KEY` est définie par le module lorsque `enable_api_key = true` (Lab 3) ; ne la définissez pas vous-même.
- L'exemple propre à `environment_variables`, `EMBY_PublishedServerUrl`, est un paramètre d'Emby que le module ne définit ni ne teste ; le fait que cette version d'Emby le prenne en compte n'a pas été vérifié.
- **Ne définissez jamais `PORT`.** Cloud Run la définit à partir de `container_port` et rejette toute révision qui la définit.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** découvrir ce que la sauvegarde planifiée du socle copie sur un module sans base de données, et comment effectuer vous-même une copie des données `/config` d'Emby.

**Vous allez :** trouver le job de sauvegarde des fichiers et sa planification · voir ce que fait `backup_retention_days` ici · comprendre l'effet d'un import ici · effectuer votre propre copie de `/config`.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver. (ex. '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (ex. 7) |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'import de sauvegarde unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive. (ex. 'gcs') |
| `backup_uri` | `""` | **No** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde. (ex. 'tar') |

**What applies here.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL et ne crée donc aucun job `db-export`. Comme ce site possède un dossier sur le disque partagé, il crée à la place le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à `backup_schedule`. Le job écrit les fichiers de `/config` dans l'archive `backups/backup-<time>.tar.gz` du bucket de sauvegardes `gcs-$SERVICE-backups`, avec une copie vérifiée de chaque base de données SQLite ; si une telle copie n'est pas intègre, la sauvegarde échoue et aucune archive n'est stockée. Il copie également les fichiers des buckets du site dans `files/`. `backup_retention_days` supprime les archives plus anciennes que ce nombre de jours ; la copie en cours d'exécution dans `files/` n'est jamais purgée. `enable_backup_import = true` est réservé à un nouveau site uniquement ; la fin de l'étape 3 indique ce qu'il fait ici. `backup_source`, `backup_file` et `backup_format` ne sont lus que par un import, et `backup_uri` n'est pas transmis du tout au socle par `Emby_CloudRun/main.tf`.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # how long the backup job keeps archives
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Seul le paramètre de conservation du job de sauvegarde est modifié ; le service n'est pas touché. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
# Run a backup now and list the archive
gcloud run jobs execute "$SERVICE-files-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls "gs://gcs-$SERVICE-backups/backups/"                                                         # backup-<time>.tar.gz
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution : la mise à jour crée le job `$SERVICE-files-import` et l'exécute. Le job ne restaure que dans un site dont le dossier ne contient aucun fichier ; il s'arrête donc ici avec une erreur, ne modifie rien et la mise à jour échoue. Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez l'archive (ainsi que le dossier `files/`) du bucket de sauvegardes de l'ancien site dans le nouveau (`gcloud storage cp gs://OLD-BACKUPS/backups/backup-<time>.tar.gz gs://NEW-BACKUPS/backups/`), puis effectuez la mise à jour avec `deploy_application = true`, `enable_backup_import = true` et `backup_file = "backups/backup-<time>.tar.gz"`. Les utilisateurs se connectent ensuite avec les mots de passe de l'ancien site. Reportez-vous à la section *Restore of such a site* dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur Emby. La configuration « sans base de données » est validée sur `App_CloudRun`.*

**Protection des données de votre médiathèque.** Tout ce qu'Emby stocke — ses bases de données SQLite (utilisateurs, médiathèques, état de lecture, activité), métadonnées, illustrations, extensions et paramètres — se trouve sous `/config`, qui correspond au dossier `/share/$SERVICE` sur le disque partagé. L'archive nocturne contient l'ensemble de ces éléments. (Vos fichiers multimédias résident là où vous les avez montés ; voir le Lab 11.) Avant d'apporter une modification risquée, exécutez manuellement le job de sauvegarde comme à l'étape 3, pendant qu'aucune lecture n'est en cours et qu'aucune analyse n'a lieu, et conservez une copie de l'archive dans un autre emplacement :

```bash
gcloud storage cp "gs://gcs-$SERVICE-backups/backups/backup-<time>.tar.gz" .
```

Les options de sauvegarde propres à Emby sont des fonctionnalités du produit et n'ont pas été testées ici. Le Lab 13 présente un job planifié qui lit le point de montage.

#### Points de vigilance {#watch-out-for-5}

- `backup_retention_days` s'applique uniquement aux archives du job de sauvegarde situées dans `backups/` : une copie que vous placez vous-même dans le bucket de sauvegardes n'est jamais supprimée par ce mécanisme. Effectuez une copie ailleurs pour une conservation à long terme.
- Le bucket de sauvegardes et le dossier du site sur le disque partagé sont tous deux supprimés lors de la suppression du déploiement. Téléchargez une copie avant de procéder au nettoyage.
- Un fichier qu'Emby était en train d'écrire pendant la sauvegarde se retrouve dans l'archive dans l'état qui suit une coupure de courant ; les copies de bases de données sont vérifiées. Effectuez la sauvegarde sur laquelle vous comptez lorsque l'application est inactive.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire sur le service, voir ce qu'elle fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion via Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses services frères · voir une protection au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Autorisation binaire) / 40+ min (CI/CD) · ** coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un jeton d'accès personnel (scopes `repo`, `admin:repo_hook`), soit un identifiant d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (par exemple, 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Jeton d'accès personnel (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | Identifiant d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline managé Google Cloud Deploy. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique s'applique à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (groupe 0) mais **non transmis** par
`Emby_CloudRun/main.tf`, de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique quel que soit votre choix ; l'autorisation binaire est enregistrée sur le service, mais rien n'est bloqué.

CI/CD (externe — uniquement si vous disposez d'un dépôt et de vos identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. `enable_binary_authorization` n'est pas modifiable sans redéployer : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre locataire et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Autorisation binaire vérifiée sur `App_CloudRun` ; le pipeline GitHub relève d'une configuration externe et ne fait pas partie de cet enregistrement.*

Emby est déjà construit à partir d'un Dockerfile (le wrapper d'une ligne dans la configuration d'Emby), de sorte qu'un dépôt contenant ce Dockerfile suffit pour que le déclencheur puisse le compiler.

#### Pour aller plus loin {#explore-further-5}

- **Protection.** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : l'opération échoue au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion dans `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur de la politique, y compris lors des retours arrière.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service et ses propres jobs. La manière dont les étapes partagent le dossier `/config` sur Emby n'a pas été testée, et le verrou `rad-one-owner` est désactivé avec Cloud Deploy ; vérifiez les volumes des services de chaque étape avant d'y saisir de vraies données.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données, et que le module les refuse au lieu de ne rien faire en silence.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · découvrir le rôle des deux champs NFS renseignés dans ce groupe.
**Durée :** 5 min · ** coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Ne s'applique pas à Emby (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Ne s'applique pas à Emby. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans GCS. Ne s'applique pas à Emby. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur root. Ne s'applique pas à Emby. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour l'auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (par exemple, 'app-nfs'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Emby n'en a pas — ses données résident dans des fichiers SQLite sur le point de montage `/config`.

Les deux champs NFS de ce groupe sont associés au Lab 11 : `nfs_instance_name` cible une VM de serveur NFS spécifique au lieu d'auto-découvrir celle de Services_GCP, et `nfs_instance_base_name` nomme une VM NFS intégrée dans un déploiement autonome. Tous deux sont transmis au socle mais ne sont lus que lorsque `enable_nfs = true`, la valeur par défaut ici, est respectée.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` n'est lu que par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement indique l'échec du plan et montre que le service continue de servir sa révision actuelle (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → 302 avec trafic public). *La protection provient de la validation du socle ; l'absence de base de données est prouvée sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Emby derrière un équilibreur de charge HTTPS global doté d'un pare-feu
> d'application web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibre de charge et commute le trafic entrant) ·
accéder à Emby sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont
bloquées · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus clair du temps) · **Coût :**
oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant
qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé
nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages IP CIDR autorisées pour l'accès administratif (ex. : ['203.0.113.0/24']). |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés pour l'équilibre de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est à true (ex. : ['emby.example.com']). |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibre de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver (ex. : 7). |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry (ex. : true). REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement avec le module socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : la définition à 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définir à 0 pour désactiver (ex. : 30). REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement avec le module socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : la définition à 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend,
mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic
entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`,
ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Emby through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # 302, as on run.app
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Résultat attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur
le taux, et les deux URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non rejoué sur Emby.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `media.<your-domain>` pointant vers `LB_IP`,
  puis définissez `application_domains = ["media.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"`
  jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès servis par le CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes
  peuvent renvoyer 200 jusque-là. Patientez avant de conclure que la règle ne fonctionne pas.
- Pointez votre navigateur et les applications Emby sur le nom d'hôte de l'équilibre de charge une
  fois que Cloud Armor est activé ; l'URL `run.app` est fermée.
- Cloud Armor modifie lui-même le trafic entrant du service, la règle Emby (le trafic entrant public
  nécessite `enable_api_key`) ne s'applique donc pas ici : votre valeur `ingress_settings` est conservée
  pour le retour arrière.
- Les règles OWASP et le blocage basé sur le taux inspectent chaque requête ; la lecture en continu
  génère de nombreuses requêtes de plage. Si la lecture commence à renvoyer 403, consultez le journal
  des requêtes de l'équilibre de charge pour identifier la règle qui s'est déclenchée. *Non testé sur
  Emby.*
- Le module ne définit aucune politique de cache CDN propre ; les valeurs par défaut de Cloud CDN
  déterminent donc ce qui est mis en cache. Vérifiez les en-têtes ci-dessus avant de vous appuyer sur le
  CDN pour Emby.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibre de charge lorsque Cloud
  Armor est actif.
- `image_retention_days`, `max_images_to_retain` et `delete_untagged_images` ne peuvent pas nettoyer
  l'Artifact Registry partagé dont Services_GCP a la propriété (voir le tableau).
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibre de charge, la règle, le certificat et l'IP, et remet le trafic
entrant à votre valeur `ingress_settings` (`all` après la tâche 2, `internal` si
vous avez conservé la valeur par défaut). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** relire le point de montage sur disque partagé qui héberge les bases de données d'Emby,
> ajouter un bucket multimédia en tant que dossier de bibliothèque à côté de celui-ci et prouver que
> les données survivent à une nouvelle révision.

**Vous allez :** lire le montage `/config` depuis la révision · ajouter un bucket multimédia et le
monter à côté de `/config` · effectuer une écriture -> une nouvelle révision -> une relecture.
**Durée :** 30 min · **Coût :** faible (stockage multimédia) · **Prérequis / configuration
externe :** les deux options CMEK créent un trousseau de clés et des clés KMS ; elles n'ont pas été
sollicitées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage Emby est créé automatiquement. |
| `enable_nfs` | `true` | **Non** | Conserve les données d'Emby (/config) sur le disque partagé du projet. Décision prise pour un nouveau site uniquement : un site dont la bibliothèque se trouve déjà dans le bucket y reste, car une mise à jour ne déplace aucun fichier. |
| `nfs_mount_path` | `"/config"` | **Non** | Emplacement où le disque partagé est monté dans le conteneur. Les données d'Emby y étant hébergées, il s'agit toujours de /config. |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes de système de fichiers via GCS Fuse. Le bucket de stockage Emby est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini à true, crée un trousseau de clés CMEK KMS et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini à true, active le chiffrement CMEK des images de conteneur dans Artifact Registry. |

**Comment Emby utilise ce groupe.** Sur un nouveau site, `enable_nfs = true` place `/config` sur le disque
partagé du projet, dans le dossier `/share/$SERVICE`. `EMBY_CONFIG_DIR=/config` y pointe Emby afin que ses bases de
données SQLite, ses métadonnées, ses visuels et ses plugins résident tous sur ce disque. La
configuration d'Emby crée également le bucket `gcs-$SERVICE-storage` (selon ce que vous indiquez dans
`storage_buckets`) ; sur un tel site, il n'est pas monté et reste vide. Le module ne monte **aucun dossier
multimédia** : vos films et musiques ont besoin d'un endroit où résider, et ce lab en ajoute un.

**L'emplacement de la bibliothèque est déterminé une seule fois.** Chaque plan recherche l'endroit
où le site conserve sa bibliothèque. Un site qui l'a dans le bucket y reste, car une mise à jour ne
déplace aucun fichier. Un site qui l'a sur le disque partagé reste sur le disque, et `enable_nfs = false`
est alors refusé au moment du plan, car cela supprimerait le dossier contenant la bibliothèque.
`nfs_mount_path` vaut toujours `/config` lorsque le disque héberge les données d'Emby ; tout
autre chemin est refusé, à l'exception de `/mnt/nfs`, une ancienne valeur par défaut qui est lue
comme `/config`.

**`gcs_volumes` s'ajoute aux montages du module.** Vos entrées sont montées à côté de `/config` ;
vous n'avez rien à répéter. Ne montez pas de bucket directement sur `/config`.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", versioning_enabled = false },      # a bucket for media files
]
gcs_volumes = [
  # The media bucket; bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/media", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et une nouvelle révision qui le monte. Comptez environ 3 à 5 minutes, plus le
temps de démarrage d'Emby.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|path: /share"
# expect the shared disk (/share/$SERVICE) at /config and gcs-$SERVICE-media at /media
```

Téléchargez une courte vidéo que vous êtes autorisé à utiliser dans le bucket multimédia :

```bash
gcloud storage cp "<local-video-file>" "gs://gcs-$SERVICE-media/movies/"
```

Dans Emby, allez dans **Dashboard → Libraries → New Library** (Tableau de bord -> Bibliothèques -> Nouvelle bibliothèque), type de contenu *Movies*, dossier `/media/movies` ; lancez
l'analyse et l'élément apparaît. Préférez un fichier que le navigateur peut lire directement : un
transcodage logiciel sur 1 vCPU via GCS Fuse peut saccader.

**Écriture → nouvelle révision → relecture.** Forcez une nouvelle révision :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Reconnectez-vous : l'administrateur, la bibliothèque et l'élément analysé doivent toujours être
présents. (L'étape de **mise à jour** suivante supprime à nouveau la variable `LAB_RESTART`, ce qui est
sans conséquence.) *Montages GCS Fuse vérifiés sur `Odoo_CloudRun` ; cette étape n'a pas été exécutée sur
Emby avec le disque partagé.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.
- Définissez le montage multimédia sur `readonly = false` uniquement si Emby doit écrire dans vos
- dossiers multimédias (par exemple, pour enregistrer des visuels à côté des fichiers).
- Seul un site qui conserve `/config` dans le bucket peut utiliser le disque partagé pour le
  contenu multimédia, avec `enable_nfs = true` et un `nfs_mount_path` propre tel que `/mnt/nfs`.
  Sur un nouveau site, utilisez `gcs_volumes` pour les médias. *Non testé.*

#### Points de vigilance {#watch-out-for-8}

- **Ne définissez pas `enable_nfs = false`** sur un site qui utilise le disque partagé : le plan est refusé
  et rien n'est modifié.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut par défaut true), y compris vos médias téléchargés. Le bucket `storage` est ajouté par le
  module lui-même et n'est pas affecté.
- L'analyse d'une bibliothèque volumineuse via GCS Fuse est lente, et Emby écrit son état de visionnage
  et son activité dans SQLite sur le disque partagé. Une analyse et une lecture en continu prolongées
  n'ont pas été testées sur cette architecture.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-media and the media in it
gcs_volumes     = []     # /config is not affected
```

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » du module et les sécurités qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données Cloud SQL ou de proxy · observer le plan refuser une rotation · identifier les champs de ce groupe qui sont sans effet sur ce module.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Emby n'a pas de base de données SQL ; le database_type est fixé à NONE par Emby_Common. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Emby n'a pas de base de données SQL. Transmis au socle pour raisons de compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Elle régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est supprimée, il n'y a donc pas de retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-la une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie la rotation automatisée des mots de passe de base de données. Non applicable — Emby n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — Emby n'a pas de base de données SQL. (ex. : 90) |

**Ce qui s'applique ici.** La configuration d'Emby fixe `database_type = "NONE"`, et le socle récupère le type de base de données à partir de la configuration de l'application, et non depuis le formulaire : le champ `database_type` est transmis mais ignoré, de sorte que sa modification ne provisionne rien (le même comportement a été mesuré sur AdGuardHome_CloudRun). En l'absence de base de données, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun job de base de données. `database_password_length` ne change donc rien (son avertissement décrit une base de données que ce module ne possède pas), et `rotation_propagation_delay_sec` n'est lu que lors d'une rotation. Le proxy Cloud SQL est désactivé dans le wrapper lui-même (`enable_cloudsql_volume = false` dans `Emby_CloudRun/main.tf`).

#### Étape 1 — Configurer {#step-1--configure-10}

Soumettez ceci et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. L'opération échoue au stade du plan avec le message *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."*, rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                         # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

Le service embarque bien `DB_NAME` et `DB_USER` (tous deux correspondant au nom du service), `DB_PORT = "0"` ainsi qu'un champ `DB_HOST` vide : le socle les injecte quel que soit le type de base de données (mesuré sur AdGuardHome_CloudRun). Emby ne les lit pas. *`database_type = "NONE"` avec `enable_cloudsql_volume = false` est avéré sur `App_CloudRun` ; non rejoué sur Emby.*

#### Points de vigilance {#watch-out-for-9}

- La sécurité lit le champ `database_type` du formulaire. Le définir sur un moteur permettrait à la rotation de contourner sa vérification au moment du plan alors que le socle ne provisionne toujours aucune base de données ; laissez-le sur `NONE`.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents aux côtés d'Emby.

**Vous allez :** ajouter une paire enchaînée de jobs d'initialisation · ajouter un job nocturne qui monte le dossier `/config` et en indique la taille · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés pendant le déploiement. Emby ne requiert aucun job d'initialisation par défaut ; fournissez uniquement des jobs pour le chargement de données personnalisées ou des tâches de migration. |
| `cron_jobs` | `[]` | Oui | Tâches planifiées récurrentes déployées en tant que jobs Cloud Run. (ex. : pour des instantanés de collections ou des tâches de maintenance). |

Emby n'a **pas de job d'initialisation par défaut** — le serveur crée ses bases de données au premier démarrage, et la configuration d'Emby n'injecte aucun job — il n'y a donc rien à rappeler. Les jobs s'exécutent en tant que jobs Cloud Run distincts ; ils peuvent monter le même dossier du disque partagé (`mount_nfs = true` le monte au même chemin, `/config`) mais ne doivent le lire que lorsque le service est en cours d'exécution : un job ne prend pas le verrou `rad-one-owner`.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First lab job"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab first job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },        # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab second job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "data-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /config && find /config -name '*.db' -exec ls -l {} +"]
  mount_nfs = true                                        # the site's folder on the shared disk, at /config
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-data-size` ainsi que le déclencheur Scheduler, et exécute les deux jobs d'initialisation dans l'ordre. Le service lui-même n'est pas modifié. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-data-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-data-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-data-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # sizes and the database file
```

Résultat attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; le planificateur est `ENABLED` avec votre expression cron ; l'exécution manuelle journalise la taille de `/config` et des fichiers de base de données d'Emby. *Vérifié sur `Odoo_CloudRun`, ordonnancement des jobs et planificateur du Lab 13 ; non rejoué sur Emby.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Transformez le job cron en une copie supplémentaire des sauvegardes (Lab 7) avec `image = "gcr.io/google.com/cloudsdktool/google-cloud-cli:slim"` et `args = ["gcloud storage rsync -r gs://<backups-bucket>/backups gs://<your-own-bucket>/emby"]` (noms de buckets littéraux — Cloud Run ne développe pas `$(VAR)` ; le compte de service du job a besoin d'un accès en écriture à votre bucket). *Code uniquement.*

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.
- `mount_gcs_volumes` nomme un volume de la liste des volumes GCS du service, par exemple l'entrée `media` du Lab 11. `/config` n'en fait pas partie ; il nécessite `mount_nfs = true`.
- N'écrivez pas dans `/config` depuis un job pendant que le service est en cours d'exécution.
- Un job `alpine` s'exécute en root, ce qui lui permet de lire les fichiers d'Emby. *Code uniquement.*

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de démarrage TCP et de vivacité HTTP d'Emby, identifier quels champs de sonde sont actifs, puis ajouter un test de disponibilité et votre propre alerte.

**Vous allez :** lire les sondes actives · trouver un chemin qui répond 200 et y ajouter un test de disponibilité · ajouter une alerte sur le volume de requêtes · observer quels champs de sonde sont inertes.
**Temps :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Cloud Run. Confirmée active : Emby n'a AUCUN point de terminaison /health (404) — utilise une vérification TCP à la place. Le démarrage à froid d'Emby (chargement de ses nombreux points d'entrée/plugins) prend réellement plusieurs minutes, ce qui a été confirmé en conditions réelles comme dépassant le budget de sonde total précédent de 115 s — dimensionné généreusement ici. Exemple : &#123; enabled = true, type = "TCP", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 15, failure_threshold = 40 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité (readiness) Cloud Run. Confirmée active : Emby n'a AUCUN point de terminaison /health (404 — hypothèse obsolète d'un modèle) ; Cloud Run rejette également catégoriquement les sondes de vivacité de type TCP, cette sonde utilise donc HTTP sur '/' (confirmée active : redirection 302 vers l'assistant de configuration, et non une erreur). Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité (readiness). Utilise /health (le point de terminaison de vivacité dédié d'Emby). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Emby. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte à seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Les sondes actives proviennent de `startup_probe` et `liveness_probe`**, que la configuration d'Emby transmet au socle :

- `startup_probe` — **TCP** sur le port 8096, délai initial de 30 s, toutes les 15 s, jusqu'à 40 échecs (un budget d'environ dix minutes et demie). Emby n'a pas de point de terminaison `/health` (il renvoie 404), et son premier démarrage — chargement de ses points d'entrée et de ses plugins — a été mesuré comme dépassant le budget initial de 115 s, d'où ce seuil généreux.
- `liveness_probe` — **HTTP** `GET /`, délai initial de 60 s, toutes les 30 s, 3 échecs. Cloud Run n'accepte pas de sonde de vivacité TCP, le module utilise donc `/`, qui répond par une redirection **302** vers le client web ; la sonde considère cela comme un succès.

`startup_probe_config` et `health_check_config` sont déclarés et transmis mais le socle utilise à la place les sondes de la configuration de l'application, de sorte que leur modification n'a aucun effet sur la révision. (La description de `health_check_config` — « Utilise /health (le point de terminaison de vivacité dédié d'Emby) » — contredit les descriptions de sonde ci-dessus ; Emby ne possède pas un tel point de terminaison.)

#### Étape 1 — Configurer {#step-1--configure-12}

Un test de disponibilité nécessite une URL publique (entrée publique de la tâche 2) et au moins une instance chaude (`min_instance_count = 1`, la valeur par défaut). Il requiert également un chemin qui répond **200** : `/` répond 302, ce qu'un test de disponibilité ne considère pas comme un succès par défaut. Trouvez d'abord un chemin répondant 200 sur votre déploiement — le point de terminaison public system-info d'Emby est le candidat habituel :

```bash
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/System/Info/Public"   # use it only if this is 200
```

*Non mesuré sur ce module — à vérifier avant de s'y fier.* Ensuite :

```hcl
uptime_check_config = { enabled = true, path = "/System/Info/Public", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "emby-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte ; la révision reste inchangée. Environ 2 minutes. Avec une entrée interne, le socle ne crée pas du tout le test de disponibilité, car le point de terminaison n'est pas accessible publiquement.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # tcpSocket 8096; httpGet path /
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~emby-request-volume" \
  --format="table(displayName,enabled)"
```

*Tests de disponibilité et politiques d'alerte vérifiés sur `App_CloudRun` ; non rejoués sur Emby. Le succès de la sonde de vivacité sur `/` a été observé en septembre 2026.*

#### Pour aller plus loin {#explore-further-9}

- Remplacez `health_check_config.path` par `/nope` et appliquez : la sonde de vivacité de la révision appelle toujours `/`. C'est le champ inerte, ainsi démontré.
- Abaissez drastiquement `startup_probe.failure_threshold` et observez une nouvelle révision échouer à passer à l'état Ready (Prêt) alors qu'Emby est encore en cours de démarrage ; le trafic reste sur la révision précédente. Restaurez la valeur ensuite. *Code uniquement.*

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : l'interface front-end de Cloud Run répond elle-même à ce chemin, de sorte qu'un test externe échouerait indéfiniment alors même que le service est sain.
- Définir `min_instance_count = 0` (Lab 4) supprime le test de disponibilité lors du prochain apply — un test effectué sur un service à mise à l'échelle à zéro (scale-to-zero) indique soit qu'il est inactif pendant son sommeil, soit le maintient chaud.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20–30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont journalisées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **même si vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-10}

- Relisez le mot de passe de l'administrateur (Tâche 2, étape 4) et trouvez son entrée dans l'explorateur de journaux (Logs Explorer) — les entrées d'accès aux données n'existent que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-12}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

*Vérifié le `App_CloudRun`, journalisation d'audit et chemin d'évitement de VPC-SC ; non réexécuté sur Emby.*

#### Rétablir {#revert-13}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Conservez `max_instance_count = 1` (Lab 4).

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; l'image conteneur wrapper est reconstruite par Cloud Build et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~emby" --format="value(name.basename())"   # admin password, API key if enabled
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # $SERVICE-files-export and your jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"                                          # the archives of /config
   ```

5. **Effectuer une sauvegarde avant des modifications risquées** (un changement de version, de stockage ou une suppression) — le Lab 7 indique la commande. Il n'y a pas de jobs de base de données à relancer.

6. **Faire attention aux quotas régionaux.** Un service permanent (always-on) monopolise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-data-size\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Recherchez dans les journaux du service `database is locked`, `malformed` ou `disk image` — les messages qu'un problème de base de données SQLite sur le disque partagé produirait. (Une recherche simple sur `SQLITE_` correspond également aux lignes d'information inoffensives `SQLITE_DBCONFIG_*` d'Emby.) `All entry points have started` marque la fin du démarrage d'Emby.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des règles d'alerte pour le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` (il doit être 8096) ou une sonde de démarrage (startup probe) dont le budget est inférieur au premier démarrage lent d'Emby empêche la révision de devenir prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 depuis votre poste de travail sur une révision saine :** le `ingress_settings = "internal"` par défaut (Tâche 2) — `404 Page not found` est la réponse attendue.
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — la réponse de l'application, une erreur 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou l'erreur 404 d'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Les bibliothèques ont disparu et seul l'utilisateur `admin` existe :** `/config` n'est pas le dossier propre du site. Vérifiez les montages de volume de la révision (Tâche 2, étape 2) ; la cause habituelle est un `application_name` ou `tenant_id` modifié, ou un `EMBY_CONFIG_DIR` personnel (Lab 6).
- **Révision rejetée mentionnant `PORT` :** une variable d'environnement nommée `PORT` a été ajoutée (Lab 6). Cloud Run la définit lui-même ; supprimez-la.
- **`database is locked` ou `malformed` dans les journaux :** deux processus écrivent simultanément sur les fichiers SQLite — vérifiez qu'aucun job n'écrit dans `/config` (Lab 13) et qu'aucun `traffic_split` n'est défini (Lab 4).
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` via le frontal ; utilisez un chemin qui renvoie 200, et non `/` (qui renvoie 302) (Lab 14). Aucun test de disponibilité du tout : `min_instance_count` a été abaissé à 0 (Lab 4).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant toute modification (Labs 2, 5, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** examinez l'historique de Cloud Build pour le journal du build défaillant sous Cloud Build → History. Un tag `application_version` inexistant provoque cet échec.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière activée, toute identité extérieure à `fence_administrators` est bloquée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services permanents ; réduisez la voilure des autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour les pièges spécifiques à chaque paramètre.

---

<!-- translated-from: docs/labs/Emby_CloudRun.md @ 3ab7d334 sha256:669d042cea6e -->

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, le dossier du site sur le disque partagé **avec les bases de données qu'il contient**, le bucket de stockage, tout bucket multimédia ajouté lors du lab 11 **avec vos médias**, le secret du mot de passe administrateur, le secret de la clé API si vous l'avez activé, le bucket de sauvegardes, les jobs Cloud Run et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le registre partagé, le disque partagé lui-même) sont gérées séparément et ne sont pas supprimées ici. Téléchargez d'abord une archive de sauvegarde (lab 7) et votre bucket multimédia si vous souhaitez les conserver.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments qui n'appartiennent pas au module — supprimez-les vous-même :

| Laissé par | Élément | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans conséquence |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagé ; à conserver ou à supprimer délibérément |
| Lab 23 | Politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec l'erreur `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** (Supprimer).

---

### Notes propres à Emby pour les tâches 3 à 6 {#emby-specific-notes-for-tasks-36}

- **L'état de votre serveur correspond au dossier situé sur le disque partagé.** `/share/$SERVICE` correspond à `/config` d'Emby : ses bases de données SQLite (utilisateurs, bibliothèques, état de lecture, activité), ses métadonnées, ses illustrations et ses plugins. L'archive nocturne constitue une sauvegarde complète du serveur, et la suppression du déploiement supprime les deux. Les fichiers multimédias se trouvent là où vous les avez montés (lab 11).
- **Un seul écriture (writer).** Conservez `max_instance_count = 1` et évitez `traffic_split` ; le verrou `rad-one-owner` permet à un seul conteneur à la fois d'utiliser les fichiers SQLite.
- **Privé par défaut.** L'accès (ingress) par défaut est `internal` ; pour l'ouvrir, vous devez configurer `enable_api_key = true` lors de la même mise à jour (tâche 2, lab 5). La clé n'est pas un identifiant Emby.
- **Premier accès.** L'administrateur `admin` existe déjà ; connectez-vous avec le mot de passe généré et modifiez-le (tâche 2).
- **Démarrage lent.** Une nouvelle révision peut prendre plusieurs minutes pour réussir sa sonde de vivacité TCP (TCP startup probe) ; il s'agit du chargement d'Emby, pas d'un blocage (lab 14).
- **N'ajoutez jamais `PORT`.** Emby écoute sur `container_port = 8096` ; une variable explicite `PORT` est rejetée par Cloud Run.
- **Mises à niveau.** Modifiez `application_version` (lab 3) ; le wrapper est reconstruit par Cloud Build. Effectuez d'abord une sauvegarde.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais dans le formulaire ; elles sont définies par la plateforme. Bon nombre d'entre elles ne sont déclarées que pour refléter le socle : `Emby_CloudRun/main.tf` et `emby.tf` ne les transmettent pas, les modifier n'a donc aucun effet — ces lignes le signalent. Les alias `db_*_env_var_name` sont transmis, mais en l'absence de base de données, ils ne feraient que répéter les valeurs fictives `DB_*` décrites dans le lab 12.

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. (ex. : "Emby Cloud Run : déployer le serveur multimédia auto-hébergé Emby sur Google Cloud Run.") |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels commutateurs create_* de Services_GCP doivent être activés lors du dimensionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reprennent à l'identique (1:1) les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le parcours de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est celle que reçoit tout déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais une demande qu'une chaîne de dépendances automatisée devrait initier d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. (ex. : 50) |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Indique si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Impose le déploiement du module Services_GCP avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au stade du plan (plan time) avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-le sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). **Transmis par ce wrapper — aucun effet ici.** |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs pouvant afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs chargés de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service à emprunter (impersonation) lors de l'appel des API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | voir `false` | Oui | Injecte un conteneur secondaire Cloud SQL Auth Proxy. Emby n'utilise pas Cloud SQL — cette valeur doit rester à false. **Fixé à `false` dans `main.tf` ; ce champ n'a aucun effet.** |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). **Non transmis par ce wrapper — aucun effet ici.** |
| `additional_containers` | voir `[]` | Oui | Conteneurs secondaires (SIDECAR) au sein du pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole autre que HTTP/loopback que la communication service à service de Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (ingress) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour le répertoire de données d'une base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 &#125;]. **Non transmis par ce wrapper — aucun effet ici.** |
| `additional_services` | voir `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'accès (ingress) par défaut est strictement interne (internal-only). **Non transmis par ce wrapper — aucun effet ici.** |
| `application_database_name` | voir `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | voir `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. **Non transmis par ce wrapper — aucun effet ici.** |
| `backup_file` | voir `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. **Non transmis par ce wrapper — aucun effet ici.** |
| `container_image` | voir `""` | Oui | URI d'image pour `prebuilt` (requis dans ce cas — vérification au moment du plan), ou source de mise en miroir. **Non transmis par ce wrapper — aucun effet ici.** |
| `container_image_source` | voir `"custom"` | Oui | `custom` compile l'image avec Cloud Build ; `prebuilt` déploie `container_image` tel quel. **Non transmis par ce wrapper — la configuration d'Emby compile toujours son image de wrapper (`custom`).** |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). **Non transmis par ce wrapper — dimensionnez Emby avec `cpu_limit` et `memory_limit` (lab 4).** |
| `db_password_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (le même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | voir `false` | Oui | Identique à ci-dessus pour les plugins MySQL. **Non transmis par ce wrapper — aucun effet ici.** |
| `enable_postgres_extensions` | voir `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. **Non transmis par ce wrapper — aucun effet ici.** |
| `enable_redis` | voir `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans authentification) `REDIS_URL`. En l'absence de `redis_host`, l'hôte est la VM NFS (qui exécute Redis). **Fixé à `false` dans `main.tf` ; ce champ n'a aucun effet.** |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'interrompre l'opération. Permet de borner les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de rester suspendu jusqu'au délai d'attente global (timeout) du build. Définissez cette valeur au moins égale au temps d'exécution de la tâche du job multiplié par (max_retries + 1), plus une marge. **Non transmis par ce wrapper — aucun effet ici.** |
| `module_writable_secret_ids` | voir `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. **Non transmis par ce wrapper — aucun effet ici.** |
| `mysql_plugins` | voir `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de règles de robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) en cas d'appel depuis un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement autonome de App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | voir `""` | Yes | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. **Non transmis par ce wrapper — aucun effet ici.** |
| `nfs_volume_name` | voir `"nfs-data-volume"` | Yes | Nom de volume utilisé sur la révision. **Non transmis par ce wrapper — aucun effet ici.** |
| `postgres_extensions` | voir `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (données géospatiales), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement autonome de App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR de sous-réseau principal du VPC **intégré** (inline) (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. **Non transmis par ce wrapper — aucun effet ici.** |
| `redis_auth` | voir `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH enabled), définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux (logs), mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. Définir une valeur MODIFIE également ce que le socle (Foundation) injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | voir `""` | Yes | Hôte Redis explicite (ex. : une IP Memorystore). Memorystore n'est jamais découvert automatiquement. **Non transmis par ce wrapper — aucun effet ici.** |
| `redis_port` | voir `"6379"` | Yes | Injecté en tant que `REDIS_PORT`. **Non transmis par ce wrapper — aucun effet ici.** |
| `sql_instance_base_name` | voir `"app-sql"` | Yes | Nom de base pour une instance intégrée (inline) (autonome uniquement). **Non transmis par ce wrapper — aucun effet ici.** |
| `sql_instance_name` | voir `""` | **Non** | Cible une instance spécifique au lieu d'utiliser la découverte. **Non transmis par ce wrapper — aucun effet ici.** |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Emby sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, épingler `application_version`, tracer la nouvelle image et la nouvelle révision, et comprendre ce qu'est réellement la clé d'API optionnelle |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le processeur et la mémoire pour le transcodage, comprendre pourquoi Emby s'exécute avec exactement une instance, et ajouter un libellé au service |
| Lab 5 — Ingrès, VPC et IAP | Déplacer Emby entre un ingrès interne et un ingrès public (et la règle de clé d'API qui le contrôle), et placer la connexion Google en amont |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée avec des identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Découvrir ce que copie la sauvegarde planifiée lorsqu'il n'y a pas de base de données, et apprendre à effectuer vous-même une copie des données `/config` d'Emby |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Emby, qui ne possède pas de base de données SQL |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN en amont d'Emby, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Relire le point de montage `/config`, ajouter un bucket multimédia monté à côté en tant que dossier de bibliothèque, et prouver que les données survivent à une nouvelle révision |
| Lab 12 — Base de données sous-jacente | Comprendre la configuration « sans base de données » d'Emby et les vérifications au moment du plan qui garantissent sa cohérence |
| Lab 13 — Jobs et tâches planifiées | Ajouter vos propres jobs d'initialisation en chaîne et un job planifié qui rapporte la taille du point de montage `/config` |
| Lab 14 — Observabilité et santé | Lire les sondes de démarrage TCP et de vivacité HTTP d'Emby, identifier les champs de sonde actifs, et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 23 — VPC Service Controls et journaux d'audit | Activer la journalisation d'audit détaillée, et tenter de configurer un périmètre VPC-SC tout en vérifiant s'il a réellement été créé |
