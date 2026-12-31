---
title: "Cloudreve sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Cloudreve sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

# Cloudreve sur Cloud Run — Guide de lab {#cloudreve-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Cloudreve_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 et 2) environ 25 à 35 minutes, dont une grande partie d'attente pour le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 6 à 7 heures.

Cloudreve est un service d'hébergement de cloud et de partage de fichiers autohébergé : les utilisateurs chargent des fichiers via une interface Web et les partagent par lien. Le module **Cloudreve on Cloud Run** déploie Cloudreve **v3** (l'image est buildée `FROM cloudreve/cloudreve`, épinglée à `3.8.3` lorsque `application_version` est `latest`) en tant que service Cloud Run v2 unique (gen2) à l'écoute sur le port 5212. Cloudreve ne nécessite **pas de Cloud SQL** : il conserve tout — sa base `conf.ini` générée, une base de données **SQLite** intégrée (`cloudreve.db`), les fichiers chargés et les avatars — sous son répertoire de travail `/cloudreve`, et le module y monte le **partage NFS partagé** du tenant (`enable_nfs = true`, `nfs_mount_path = "/cloudreve"`). Il s'exécute avec au maximum une seule instance (`max_instance_count = 1`, appliqué au moment du plan) car cette base de données possède un écriture unique. Un petit wrapper de point d'entrée dans l'image rend la disposition persistante : il injecte un chemin de base de données absolu dans `conf.ini` et lie les répertoires relatifs `uploads`/`avatar` de Cloudreve sur le partage sous `/cloudreve/data/`. Le module ne crée aucun secret — au premier démarrage, Cloudreve génère son propre mot de passe administrateur et l'affiche dans les journaux — aucun job d'initialisation et pas de Redis. Tout le reste — réseau, identité, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de politique de stockage et de partage de Cloudreve. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion avec le mot de passe administrateur généré et un premier chargement. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière. Trois groupes (7, 9 et 12) concernent principalement une base de données Cloud SQL que cette application n'utilise pas ; ces labs montrent ce que font les garde-fous à la place.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Cloudreve avec les valeurs par défaut, se connecter avec le mot de passe administrateur généré, charger un fichier et trouver chaque ressource créée | 25-35 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Cloudreve avec son propre compte de service au lieu de celui partagé par le tenant | 20-25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire pour les transferts de fichiers, comprendre pourquoi le plan refuse une seconde instance, et choisir entre une instance chaude et la mise à l'échelle à zéro | 25-35 min | Oui, tant qu'une instance est maintenue chaude | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant Cloudreve — et voir l'impact sur les liens de partage | 15-30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et de type Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et étiqueter/annoter le service | 20-30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Découvrir le contenu de la sauvegarde planifiée lorsqu'il n'y a pas de base de données Cloud SQL, comprendre l'effet d'une importation de sauvegarde ici, et identifier l'emplacement des données réelles de Cloudreve | 15 min | Non | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer l'autorisation binaire (Binary Authorization) et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Voir le plan refuser du SQL personnalisé, et épingler ou découvrir le serveur NFS qui héberge les données de Cloudreve | 15-20 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant Cloudreve, sur un domaine nip.io ou personnalisé | 30-45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un compartiment (bucket) et un montage GCS Fuse à côté du partage NFS, et prouver que les fichiers chargés et la base de données survivent à une nouvelle révision | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer que Cloudreve utilise sa propre base de données SQLite plutôt que Cloud SQL, et voir le plan refuser la rotation des mots de passe | 15 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation et un job planifié qui indique l'espace consommé par les transferts sur le partage NFS | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer l'audit des journaux détaillé et tenter de configurer un périmètre VPC-SC, puis vérifier s'il a réellement été créé | 20-30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Cloudreve depuis la plateforme RAD, vous connecter avec le mot de passe administrateur généré au premier démarrage et localiser chaque ressource provisionnée par le module.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le compartiment ou la politique déployé.
- Expliquer où résident la base de données et les fichiers de Cloudreve, et prouver qu'ils survivent à une nouvelle révision.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le serveur NFS partagé, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris l'ensemble des éléments des labs de fonctionnalités — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple `cloudrevedemo1a2b3c4d`), et les ressources associées à l'application prennent ce nom en préfixe : le compartiment de stockage est `gcs-$SERVICE-storage`. La Tâche 1 définit `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les saisies selon les noms du lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms des champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple, un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (Appliquer la sécurité des mises à jour) du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au moment du *plan* avec un message d'erreur nommant la variable, et rien n'est modifié : c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** (Retour arrière) avant de commencer le lab suivant, sauf si un lab indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; veillez donc à répéter vos propres entrées précédentes ainsi que les valeurs par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous attribuez le même nom à une nouvelle entrée.
- **Vérification par lecture de l'objet déployé.** Un apply réussi indique uniquement que Terraform a terminé son exécution. Chaque étape *Verify* lit le service, le job, le bucket, le secret ou la règle en direct, ou teste l'point de terminaison (endpoint). Les tests de groupe du socle (foundation) appelés par ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** : elles sont définies par la plateforme ou par un module conteneur (wrapper). Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Cloudreve (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut, et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, comme la vérification d'un projet que vous fournissez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme construit l'image avec Cloud Build (l'image Cloudreve en amont plus le wrapper du point d'entrée), crée le bucket `storage` et démarre le service avec le partage NFS du locataire (tenant) monté sur `/cloudreve`. Lors de son premier démarrage, Cloudreve initialise sa base de données SQLite sur le partage et crée le premier administrateur. Il n'y a pas de Cloud SQL, pas de secret et pas de job d'initialisation, de sorte qu'un premier déploiement consiste principalement en la construction de l'image : comptez environ **10 à 20 minutes**, voire plus si `Services_GCP` doit être provisionné au préalable. Le serveur NFS partagé doit être en cours d'exécution pour que le partage puisse être monté.

3. Une fois l'opération terminée, recherchez les ressources à l'aide de filtres agnostiques quant au nom, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~cloudreve" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

Le déploiement de base avec les valeurs par défaut : 1 vCPU / 1 Gio, une instance maintenue au chaud et jamais plus d'une (`min_instance_count = max_instance_count = 1`), gen2, trafic entrant public (public ingress)
(`ingress_settings = "all"`), le partage NFS sur `/cloudreve`, pas de Redis, pas de Cloud SQL. Le bucket
`gcs-$SERVICE-storage` est créé mais **non monté** tant que le NFS est actif — la configuration partagée
ne le monte sur `/cloudreve` que lorsque `enable_nfs = false`, ce que ce module déconseille
(Lab 11).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par chaque module déployé pour le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) ; la limite est fixée par la contrainte de 30 caractères maximum de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisé comme valeur de repli (fallback) lorsque la découverte du réseau ne permet pas de déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 200
   ```

   `/` est le chemin appelé à la fois par le démarrage et par la sonde de vivacité (liveness probe) ; Cloudreve ne dispose pas d'un point de terminaison de santé séparé. Il a renvoyé 200 lors de l'exécution de base.

2. **Première connexion.** Le module ne crée aucun identifiant. Cloudreve v3 génère le premier administrateur lors de son premier démarrage et affiche les identifiants une seule fois dans les logs du conteneur :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND (textPayload:\"Admin user name\" OR textPayload:\"Admin password\")" \
     --project="$PROJECT" --freshness=1d --limit=10 --format="value(timestamp,textPayload)"
   ```

   Ouvrez `$SERVICE_URL`, connectez-vous avec ce nom d'utilisateur (`admin@cloudreve.org`) et ce mot de passe, et modifiez immédiatement les deux dans les paramètres utilisateur — le mot de passe se trouve dans les logs de votre projet. Partagez un fichier et ouvrez son lien dans une fenêtre de navigation privée : il commence par l'adresse propre du site. (Les sites installés avant janvier 2027 généraient des liens vers `http://localhost` ; une mise à jour corrige l'adresse.)

3. **Vérifier que la disposition est sur le partage.** Le point d'entrée enregistre dans les logs ce qu'il a fait avec `conf.ini` et les répertoires de téléchargement à chaque démarrage :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"cloudreve-entrypoint\"" \
     --project="$PROJECT" --freshness=1d --limit=10 --format="value(timestamp,textPayload)"
   ```

   Résultat attendu au premier démarrage : `seeded /cloudreve/conf.ini with DBFile=/cloudreve/cloudreve.db`
   et `uploads/avatar -> /cloudreve/data`. À chaque démarrage ultérieur, la première ligne devient
   `already defines [Database] — leaving it alone`, et aucune nouvelle ligne `Admin password` n'apparaît —
   c'est le signal que la base de données a été trouvée sur le partage plutôt que recréée.

4. Téléchargez un petit fichier via l'interface web ; vous le relirez après un redémarrage dans le Lab 11.

5. Vérifiez le point de montage et le port configuré par le module :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "containerPort|mountPath|nfs:|server:|path:|minScale|maxScale"
   ```

   Résultat attendu : `containerPort: 5212`, un volume NFS monté sur `/cloudreve`, `minScale: '1'` et
   `maxScale: '1'`.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque exécutable et ressource pour le reporting des coûts, et exécuter Cloudreve sous son propre compte de service à moindre privilège (least-privilege) au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la barrière optionnelle IAM-deny (interdiction IAM) et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite
`roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être
accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs bénéficiant d'un accès IAM et recevant les notifications d'alerte de surveillance. (par exemple, ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clés-valeurs appliquées à toutes les ressources. (par exemple, &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié ne reçoit que les rôles réseau, client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le fait de basculer un déploiement en cours d'exécution peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle d'interdiction IAM (IAM deny policy) permet uniquement à son propre compte de service et aux administrateurs de barrière (fence_administrators) d'y accéder, de sorte que le compte partagé du locataire perd son accès à l'échelle du projet sur ces éléments. Nécessite dedicated_service_account_id. L'acteur du déploiement doit disposer des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources isolées de cette application lorsque fence_enabled est activé : quiconque effectue le déploiement, ainsi que les administrateurs de secours (break-glass). (par exemple, ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "files" } # lowercase keys/values
dedicated_service_account_id = "cloudreve-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: cloudreve-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~cloudreve-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Cloudreve still works under the new identity (the NFS share is reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

Connectez-vous ensuite et téléchargez le fichier que vous avez envoyé lors de la tâche 2 (Task 2) : la base de données et le fichier résident tous les deux sur le partage NFS, de sorte qu'un téléchargement réussi prouve que la nouvelle identité y accède bien. Vérifié sur App_CloudRun (le groupe 2 est du code de socle (Foundation) appelé tel quel par ce module).

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du locataire : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet pour les secrets de chaque application du locataire ; le compte dédié est limité aux secrets de cette application, ce qui l'empêche de lire les identifiants d'une autre application.
- Cette application ne possède aucun secret propre ; son attribution spécifique par application concerne son bucket de stockage :
  `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-storage"`.
- **Barrière (guide pas à pas en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'opération échoue au moment du plan (plan-time)** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` associée aux ressources de l'application ainsi qu'une règle d'interdiction (deny policy) qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération pendant une période creuse. Le fait de vider ce champ ramène Cloudreve sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (sa portée est limitée à l'application) ; le compte partagé du locataire ne l'est pas.
- `support_users` constituent de véritables attributions IAM sur le projet, et pas de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Le retour arrière (revert) du compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par l'apply.

---


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre la révision d'une version jusqu'à obtenir une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"cloudreve"` | **Non** | Identifiant interne du service Cloudreve. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et contenir entre 1 et 20 caractères alphanumériques minuscules ou des tirets. (par ex., « cloudreve », « cloudreve-prod ») |
| `application_display_name` | `"Cloudreve"` | Oui | Nom lisible par l'homme affiché dans l'interface de la plateforme et la console Cloud Run. (par ex., « Cloudreve ») |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement. (par ex., « Stockage de fichiers auto-hébergé Cloudreve ») |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker Cloudreve. Utilisez « latest » pour la version la épous récente, ou épinglez une version spécifique. (par ex., « latest », « v1.9.0 ») |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Cloudreve (lab)"                # free text, safe to change any time
description              = "Lab: team file sharing"         # becomes the Cloud Run service description
application_version      = "3.8.3"                          # was "latest" — a new tag forces a new build + revision
```

`description` est la variable propre de ce module : la configuration partagée la transmet au socle en tant que description de l'application, qui est inscrite sur le service Cloud Run. Le paramètre `application_description` du socle (Annexe) n'est pas lu par ce wrapper. `application_version` atteint le Dockerfile sous forme d'argument de build `CLOUDREVE_VERSION` ; `latest` est traduit en `3.8.3` épinglé pour le build, de sorte que passer de `latest` à `3.8.3` compile la même version sous un tag honnête.

#### Étape 2 — Appliquer {#step-2--apply-1}

Faites un **Apply** (apply) en mode avancé. Le changement de version lance Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/cloudreve:3.8.3 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 3.8.3

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Vous pouvez toujours vous connecter avec le mot de passe défini lors de la tâche 2, et le journal du point d'entrée de la nouvelle révision indique `already defines [Database] — leaving it alone` — la base de données réside sur le partage NFS, pas dans la révision. Vérifié sur App_CloudRun (incrémentation de version → nouveau build et nouvelle révision).

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et relancez l'apply : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute d'après le tag. Lisez plutôt le **digest** (condensé) de l'image dans la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Relancez l'apply avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — un nouveau build nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire ne prévient pas. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un tout nouveau service doté d'un tout nouveau répertoire de données sur le partage, ce qui fait que Cloudreve démarre à vide et génère un nouveau mot de passe administrateur.
- **Restez sur Cloudreve v3.** La structure du module (SQLite intégré à `/cloudreve/cloudreve.db`, mot de passe administrateur affiché au premier démarrage) est celle de la v3. L'exemple `'v1.9.0'` de la description `application_version` n'est pas un tag Cloudreve ; épinglez une version `3.x` telle que `3.8.3`.
- `application_name` et `tenant_id` réunis doivent respecter la limite de 63 caractères pour les noms — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Cloudreve"` et la valeur par défaut `description`. Laisser `application_version = "3.8.3"` est sans conséquence (c'est la même version `latest` builds) ; le réinitialiser à `latest` déclenche un autre build.

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Cloudreve pour les transferts de fichiers, constater que le plan refuse une deuxième instance, et choisir délibérément entre une instance chaude et le passage à zéro (scale-to-zero).

**Vous allez :** augmenter le CPU, la mémoire et le délai d'expiration des requêtes · soumettre deux instances et lire l'erreur du plan · tester le passage à zéro et chronométrer le démarrage à froid.
**Durée :** 25–35 min · **Coût :** la configuration par défaut maintient une instance active ; une taille supérieure génère plus de frais tant qu'elle fonctionne · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Cloudreve. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (par ex., « 1000m », « 2000m ») |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. À dimensionner pour la charge de travail de service de fichiers et les transferts simultanés. (par ex., « 1Gi », « 4Gi ») |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en vie. Définissez sur 1 ou plus pour éviter les démarrages à froid lors du chargement de l'index Cloudreve. (par ex., 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le CPU entre les requêtes (facturation basée sur l'instance). Nécessaire pour les tâches exécutées par l'application sans requête : planificateurs, workers de files d'attente, jobs planifiés. Valeur par défaut `false` : CPU uniquement lors du traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Pour une instance unique de Cloudreve, maintenez à 1 pour la cohérence des données. (par ex., 1) Au maximum un conteneur s'exécute, même avec une valeur plus élevée. |
| `container_port` | `5212` | Oui | Port TCP sur lequel écoute le conteneur Cloudreve. Cloud Run achemine le trafic HTTP entrant vers ce port. Par défaut : 5212 (port HTTP de Cloudreve). (par ex., 5212) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant de renvoyer une expiration de délai (timeout) 504. Plage valide : 0 à 3600. (par ex., 300) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. (par ex., &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource de service Cloud Run. (par ex., &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur Cloudreve dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour des déploiements canaris ou bleu-vert. La somme de toutes les entrées doit être exactement de 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez « http1 » pour HTTP/1.1 standard, ou « h2c » pour HTTP/2 en clair (requis pour le gRPC de Cloudreve). (par ex., « http1 » ou « h2c ») |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — Cloudreve ne possède pas de base de données Cloud SQL. |

`cpu_limit` et `memory_limit` sont les variables propres de ce module : la configuration partagée les convertit en limites de ressources du conteneur (le paramètre `container_resources` du socle dans l'Annexe n'est pas lu par ce wrapper). `min_instance_count` et `max_instance_count` transitent également par la configuration partagée. Trois descriptions ci-dessus contiennent du texte hérité : Cloudreve ne charge pas d'index au démarrage (`min_instance_count`), il ne dispose pas d'interface gRPC (conservez `container_protocol = "http1"`), et ce module ne déclare pas `cpu_always_allocated`, la facturation CPU basée sur les requêtes du socle s'applique donc.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit          = "2000m"   # 2 vCPU for concurrent uploads and thumbnailing
memory_limit       = "2Gi"
timeout_seconds    = 900       # long uploads and downloads over one request
min_instance_count = 1         # the default: no cold start
max_instance_count = 1         # the default — and the only value the plan accepts
service_labels     = { tier = "files" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour en place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`, `timeoutSeconds: 900`, ainsi que votre libellé et votre annotation. Le dimensionnement et le scaling sont vérifiés sur App_CloudRun.

#### Pour aller plus loin {#explore-further-2}

- **La protection contre l'écriture concurrente (single-writer guard).** Définissez `max_instance_count = 2` et soumettez : le plan échoue avec l'erreur `Cloudreve uses an embedded SQLite database and local file storage on a single persistent volume;
  max_instance_count must be 1`. Rien n'est modifié.
- **Passage à zéro (Scale to zero).** Définissez `min_instance_count = 0`, appliquez, laissez le service inactif pendant 20 minutes, puis chronométrez une requête : `time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`. La première requête subit un démarrage à froid (montage du NFS et ouverture de la base de données) ; les suivantes non. Cloudreve n'a pas besoin qu'une instance existe entre les requêtes contrairement à un collecteur en arrière-plan, il s'agit donc d'un choix financier plutôt que d'une contrainte technique.
- **Répartition du trafic** (à lire, ne l'exécutez pas sur des données qui vous importent). `traffic_split` maintient deux révisions actives simultanément, c'est-à-dire deux instances ouvrant le même fichier SQLite sur le partage, ce qui correspond exactement à ce que la protection ci-dessus est conçue pour empêcher ; la protection ne le détecte pas.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester sur 5212 — Cloudreve y écoute et les sondes l'interrogent.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque le NFS est activé.
- `memory_limit` en dessous de 512Mi est rejeté par Cloud Run gen2.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
timeout_seconds     = 300
min_instance_count  = 1
max_instance_count  = 1
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Cloudreve et exiger une connexion Google avant qu'quiconque ne voie la page de connexion Cloudreve.

**Vous allez :** restreindre le trafic entrant (ingress) et observer le 404 distinct · choisir un mode de trafic sortant (egress) · lire (ou appliquer) IAP et voir les garde-fous lors du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer un sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'all' pour un accès Internet public (nécessaire pour accéder directement à l'interface Web), 'internal' pour un accès VPC uniquement, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918, ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder via IAP (par exemple, ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP (par exemple, ['group:engineering@example.com']). |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (ingress) (sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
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

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200. Vérifié sur App_CloudRun (l'ingress, l'egress et IAP font partie du code du socle).

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` non authentifié
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion Cloudreve.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` affiche
  l'agent de service IAP comme invokateur et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant toute modification. C'est intentionnel : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Cloudreve inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` envoie les appels sortants de Cloudreve (par exemple les e-mails, si vous les configurez) via le VPC et Cloud NAT. Le trafic NFS utilise déjà le VPC dans les deux modes. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'invocation manquante ; la page 404 propre à Cloudreve = chemin incorrect.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le `enable_cdn` du lab 10.
- IAP ajoute une connexion en amont de Cloudreve ; Cloudreve nécessite toujours sa propre connexion en aval.
- IAP s'applique à **chaque** requête, y compris les liens de partage publics : un destinataire ne disposant pas d'une identité Google autorisée ne peut pas ouvrir un lien que vous partagez. Utilisez IAP pour une équipe interne, pas pour le partage avec des personnes externes.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver IAP restaure la liaison d'invocation publique.

---


---

### Lab 6 — Variables d'environnement & Secrets (Group 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · voir une variable en clair nommée comme un identifiant être convertie en secret · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run (par exemple, &#123; GIN_MODE = "release" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet à la réplication globale de Secret Manager de se terminer. Plage valide : 0 à 300 (par exemple, 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (par exemple, '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles de l'organisation limitant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure —, pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Remplacez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name)" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour voir la vérification du format lors du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme seulement une notification ; rien ne fait pivoter une valeur. Cloudreve n'a pas de mot de passe Cloud SQL, donc `enable_auto_password_rotation` (Lab 12) ne s'applique pas.
- Cloudreve v3 lit sa configuration à partir de `conf.ini` sur le partage, et non à partir des variables d'environnement. Par conséquent, une variable ajoutée ici atteint bien le conteneur mais Cloudreve lui-même n'en tiendra pas compte. Utilisez ce groupe pour les wrappers ou les outils sidecar. Vérifié sur App_CloudRun.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30` et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre ce que ce groupe fait pour une application dont la base de données est un fichier SQLite intégré, apprendre ce que fait ici une importation de sauvegarde et découvrir ce que contient la sauvegarde.

**Vous allez :** trouver le job de sauvegarde des fichiers et son planificateur · lire ce que ferait une importation de sauvegarde · localiser la base de données et les fichiers de Cloudreve.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver. (ex. '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (ex. 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'importation de sauvegarde lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'importation de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive. (ex. 'gcs') |
| `backup_uri` | `""` | **Non** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde. (ex. 'tar') |

Ce que cela fait ici, d'après le code :

- Le job `db-export` du socle sauvegarde une **base de données Cloud SQL**. Il n'est créé que lorsque le socle en trouve une pour cette application et, avec `database_type = "NONE"` (défini par la configuration partagée), il ne cherche aucun moteur. Étant donné que ce site possède un dossier sur le disque partagé, le socle crée plutôt le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à `backup_schedule`. Le job écrit `backups/backup-<time>.tar.gz` dans le bucket `gcs-$SERVICE-backups`. L'archive contient `nfs_files/` — chaque fichier sous `/cloudreve`, lu pendant que Cloudreve s'exécute, de sorte qu'un fichier en cours d'écriture s'y trouve comme après une coupure de courant — et `sqlite_copies/`, une copie de `cloudreve.db` que le job a ouverte et vérifiée. Le job copie également les fichiers de `gcs-$SERVICE-storage` dans `files/storage/` du bucket de sauvegardes. `backup_retention_days` correspond à la durée de conservation de ses archives par le job : lorsqu'une nouvelle archive est terminée, il supprime celles qui sont plus anciennes que ce nombre de jours, tout en conservant toujours les trois plus récentes.
- `enable_backup_import = true` n'est plus refusé au moment du plan (il l'était avant l'existence de la sauvegarde des fichiers). La mise à jour crée le job `$SERVICE-files-import` et l'exécute. Le job ne restaure une archive que dans un **nouveau** site dont le dossier ne contient aucun fichier ; sur ce site en cours d'exécution, il s'arrête avec une erreur et ne modifie rien, et la mise à jour échoue. Pour restaurer, suivez la section *Restore of such a site* dans le [guide App_CloudRun](../modules/App_CloudRun.md). `backup_source =
  "gdrive"` est refusé au plan pour cette application : l'archive est lue exclusivement depuis le bucket de sauvegardes.
- **`backup_uri` est inerte.** Sa description indique qu'il est transmis en tant que `backup_file`, mais `main.tf` transmet la variable d'annexe `backup_file`, et non `backup_uri`. Rien ne lit `backup_uri`.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à configurer : la sauvegarde des fichiers s'exécute avec les valeurs par défaut. Laissez l'import désactivé sur ce site en cours d'exécution (voir ci-dessus) :

```hcl
backup_schedule      = "0 2 * * *"   # the default: the scheduler starts the files backup job daily at 02:00 UTC
enable_backup_import = false
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Rien à appliquer si vous avez conservé les valeurs par défaut. (Avant l'existence de la sauvegarde des fichiers, une **Update** avec `enable_backup_import = true` échouait au **plan** avec `enable_backup_import = true requires
database_type to be set to a valid database engine (not "NONE")`.)

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (no …-db-export job)
gcloud storage ls "gs://gcs-$SERVICE-backups/backups/"   # one backup-<time>.tar.gz per run of the job; none before its first run
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ce que l'archive contient correspond à tout ce qui se trouve sous `/cloudreve` sur le partage NFS : `conf.ini`, `cloudreve.db` et `data/` (téléversements et avatars). Le lab 13 crée un job planifié capable de lire ce répertoire. Le job de sauvegarde des fichiers, son planificateur et le job d'importation font partie du code du socle (`App_CloudRun/files_backup.tf`) et n'ont pas été exécutés sur ce module : ils sont *uniquement du code* ici — lisez les commandes de liste ci-dessus plutôt que de vous fier à cette phrase.

#### Points de vigilance {#watch-out-for-5}

- Une copie de `cloudreve.db` que vous effectuez vous-même pendant que Cloudreve écrit peut être incohérente. Copiez-le depuis une instance au repos, ou copiez le fichier `-journal` avec lui. (La propre copie du job de sauvegarde dans `sqlite_copies/` est vérifiée ; une copie altérée fait échouer la sauvegarde.)
- La suppression du déploiement ne supprime **pas** nécessairement les données avec lui : les fichiers résident sur le serveur NFS partagé du locataire, dont `Services_GCP` est propriétaire. Vérifiez ce qu'il reste après un nettoyage (Tâche 6).

#### Rétablir {#revert-5}

```hcl
enable_backup_import = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, voir ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre à partir du service et de ses dépendances · voir une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build à chaque push · *(externe)* promouvoir une release via dev → staging → prod.
**Temps :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build. (ex. 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | GitHub Personal Access Token (PAT) pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque la politique l'exige via des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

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

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre locataire et le nom de votre application, ainsi qu'un nouveau build (et révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-5}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au plan avec un message explicite.
- **Cloud Deploy** *(externe)* : avec le déclencheur en état de marche, configurez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service. Chaque étape représente un Cloudreve distinct doté de son propre mot de passe administrateur de premier démarrage ; ne présumez pas que `dev` et `prod` partagent des fichiers.
- Vérifié sur App_CloudRun (relecture de Binary Authorization et gardes-fous Cloud Deploy au moment du plan) ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et relèvent *uniquement du code* pour ce module.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false` et `cicd_enable_cloud_deploy = false` si vous les avez définis). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont retirés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** voir le plan refuser du SQL personnalisé sur une application sans base de données Cloud SQL, et contrôler quel serveur NFS héberge les données de Cloudreve.

**Vous allez :** soumettre une configuration SQL personnalisée et lire l'erreur du plan · consulter le serveur NFS monté par le service et la façon dont `nfs_instance_name` le fixerait.
**Durée :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS. Non applicable à Cloudreve (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Non applicable à Cloudreve. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans GCS. Non applicable à Cloudreve. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur root. Non applicable à Cloudreve. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`nfs_instance_name` et `nfs_instance_base_name` comptent sur ce module, car NFS est activé par
défaut et héberge tout ce que Cloudreve stocke. Un `nfs_instance_name` vide découvre automatiquement le
serveur NFS partagé que `Services_GCP` fournit ; un nom épingle une VM NFS spécifique ; et
`nfs_instance_base_name` nomme la VM créée par le socle lui-même uniquement lors d'un déploiement
autonome sans `Services_GCP`.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-storage"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. La mise à jour échoue au stade du **plan** avec `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
# Which NFS server the revision mounts
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export | grep -A3 "nfs:"
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,zone.basename(),networkInterfaces[0].networkIP,status)"
```

Attendu : l'adresse `server:` sur la révision est égale à l'IP interne de la VM NFS `Services_GCP`,
qui doit être `RUNNING`. La protection anti-SQL personnalisé est du code du socle (`App_CloudRun/validation.tf`) ;
la découverte NFS est vérifiée sur Odoo_CloudRun.

#### Points de vigilance {#watch-out-for-7}

- **Ne pointez pas `nfs_instance_name` vers un serveur différent sur un déploiement en cours d'exécution.** Le répertoire
  de données se trouve sur l'ancien serveur ; le nouveau montage est vide, Cloudreve initialise une nouvelle base de
  données et affiche un nouveau mot de passe administrateur.
- Si la VM NFS est arrêtée ou en rupture de stock, la révision ne peut pas monter `/cloudreve` et n'est
  jamais prête.

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Cloudreve derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web (WAF),
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et commute le trafic entrant (ingress)) · joindre
Cloudreve sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et par injection SQL sont bloquées ·
activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert
globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (ex. ['cloudreve.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. (ex. true) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé en interne (inline). Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à la valeur de Services_GCP (30). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé en interne (inline). Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à la valeur de Services_GCP (30). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Prévoyez environ 15 à 17 nouvelles ressources (politique de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de transfert) et un changement de trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Cloudreve through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le débit (rate-based ban), et les deux
URL de sonde renvoient **403**. Vérifié sur App_CloudRun (l'équilibreur de charge, les règles WAF, la commutation du trafic entrant et la protection CDN sont du code du socle).

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `files.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["files.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès CDN sur un actif statique : trouvez-en un dans le code source de la page (`curl -s "https://$LB_HOST/" | grep -o 'src="[^"]*"' | head`),
  puis répétez `curl -sI "https://$LB_HOST/<that-path>" | grep -i -E "age|cache"` plusieurs fois.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant d'en conclure que la politique ne fonctionne pas.
- Une fois Cloud Armor activé, utilisez le nom d'hôte de l'équilibreur de charge ; l'URL `run.app` renvoie une erreur 404
  sur le trafic entrant. Cloudreve génère des liens directs et de partage à partir de son propre paramètre **site URL** (URL du site), qui est stocké
  dans sa base de données et non à partir de la requête — définissez-le sur le nouveau nom d'hôte dans les paramètres administrateur de Cloudreve, sinon chaque lien que vous partagez conservera l'ancienne adresse (voir la tâche 5).
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La restauration (revert) supprime l'équilibreur de charge, la politique, le certificat et l'IP, et rétablit le trafic entrant (ingress) à sa
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse à côté du partage NFS sans déplacer
> les données de Cloudreve, et prouver que la base de données et les fichiers importés sont durables.

**Vous allez :** ajouter un bucket et un point de montage · relire les points de montage · effectuer un test d'écriture-redémarrage-lecture sur un
import et sur la base de données.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été utilisées sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Contrôle si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **No** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage de Cloudreve est automatiquement créé. |
| `enable_nfs` | `true` | **No** | Monte le volume NFS partagé sur nfs_mount_path (/cloudreve). Doit rester TRUE sur Cloud Run, qui ne dispose pas de périphérique bloc. Cloudreve conserve conf.ini, sa base de données SQLite intégrée et — via les liens symboliques du point d'entrée — les imports et les avatars dans ce même répertoire. GCS FUSE ne peut pas héberger la base de données SQLite : il ne fournit ni verrouillage POSIX ni verrouillage en mémoire partagée, et ses écritures en flux nécessitent des ajouts séquentiels, tandis que SQLite écrit à des décalages arbitraires. Mesuré le 13/09/2026 sur le montage GCS FUSE fourni : BufferedWriteHandler.OutOfOrderError répété sur cloudreve.db-journal au démarrage ET lors d'un import, et une instance qui n'a pas pu démarrer du tout (échec de la sonde HTTP STARTUP 10 fois de suite). Cloudreve utilise un journal de retour arrière plutôt que WAL, le NFS constitue donc une cible saine, et min_instance_count et max_instance_count valent tous deux 1, ce qui garantit un écrivain unique. La variante GKE ne nécessite rien de tout cela : stateful_pvc_enabled y est défini sur true par défaut et obtient un véritable PVC en mode bloc. |
| `nfs_mount_path` | `"/cloudreve"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Doit être /cloudreve : c'est le WORKDIR de Cloudreve et l'unique répertoire contenant conf.ini, cloudreve.db, uploads/ et avatar/, et c'est le chemin sur lequel Cloudreve_Common monte le stockage persistant. L'ancienne valeur par défaut générique /mnt/nfs est un répertoire que Cloudreve ne touche jamais, donc enable_nfs aurait monté un partage vide sain tandis que chaque octet d'état serait resté ailleurs. |
| `gcs_volumes` | `[]` | **No** | Buckets GCS à monter en tant que volumes du système de fichiers via GCS Fuse. Le bucket de stockage de Cloudreve est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **No** | Lorsque défini sur true, active le chiffrement CMEK des images de conteneur dans Artifact Registry. |

Fonctionnement du stockage sur ce module, lu à partir du code :

- **`enable_nfs = true` et `nfs_mount_path = "/cloudreve"` constituent la persistance.** Le répertoire de
  travail de Cloudreve contient `conf.ini`, `cloudreve.db` et `data/` (les imports et les avatars, reliés
  là-bas par le point d'entrée), et le partage est monté exactement à cet endroit.
- Tant que NFS est actif, la configuration partagée **ne** monte **pas** le bucket `storage` ; il est
  créé mais reste inactif. Avec `enable_nfs = false`, il serait monté sur `/cloudreve` avec GCS Fuse —
  et l'exécution de référence a mesuré l'impact : le journal de SQLite échoue avec `OutOfOrderError`
  et l'instance échoue à sa sonde de démarrage. Laissez NFS actif.
- Vos entrées `gcs_volumes` sont ajoutées aux propres montages GCS du module. Le NFS étant actif, le module n'en a
  aucun, votre liste représente donc l'ensemble complet ; l'affirmation de la description `gcs_volumes` selon laquelle le bucket de stockage
  est "ajouté automatiquement" n'est pas vraie tant que NFS est actif.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },   # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "exports"
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-exports` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|mountPath|nfs:"
# expect the NFS volume at /cloudreve and gcs-$SERVICE-exports at /mnt/exports
```

**Écriture-redémarrage-lecture.** Importez un second fichier, puis forcez une nouvelle révision et relisez les deux :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND (textPayload:\"cloudreve-entrypoint\" OR textPayload:\"Admin password\")" \
  --project="$PROJECT" --freshness=15m --limit=10 --format="value(timestamp,textPayload)"
```

Connectez-vous avec le mot de passe que vous avez défini (et non le mot de passe généré) et téléchargez les deux fichiers : ils doivent
s'ouvrir, et les journaux doivent afficher `already defines [Database] — leaving it alone` **sans** nouvelle
ligne `Admin password`. Il s'agit de la vérification utilisée lors de l'exécution de référence : un fichier
importé via l'application a été téléchargé avec des octets identiques depuis une révision fraîche. Le montage supplémentaire et la
dérivation du nom du bucket sont du code Foundation vérifié sur Odoo_CloudRun. (La mise à jour **Update** suivante
supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.)

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-exports" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez pas `enable_nfs`**, et ne déplacez pas `nfs_mount_path` hors de `/cloudreve`. S'il est désactivé,
  la base de données bascule vers GCS Fuse et l'instance ne parvient pas à démarrer ; s'il est déplacé, le partage se monte
  dans un endroit où Cloudreve n'écrit jamais et les données restent sur le disque temporaire du conteneur.
- N'ajoutez pas d'entrée `gcs_volumes` sur `/cloudreve` ou en dessous.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  étant défini sur true par défaut).

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-exports`.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** confirmer à partir du service en cours d'exécution que Cloudreve utilise sa propre base de données SQLite et non
> Cloud SQL, et observer le plan refuser la rotation du mot de passe.

**Vous allez :** lire les variables de base de données et les volumes de la révision · soumettre une rotation de mot de passe et
lire l'erreur du plan.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Non référencé — Cloudreve n'a pas de base de données SQL ; database_type est défini de manière fixe sur NONE par Cloudreve_Common. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Cloudreve n'a pas de base de données SQL. Transmis à foundation pour des raisons de compatibilité (par exemple, 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Le mot de passe est régénéré dans Terraform et une nouvelle version de Secret Manager est écrite alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, ce qui rend tout retour arrière impossible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Il ne s'agit PAS du même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie la rotation automatisée du mot de passe de la base de données. Non applicable — Cloudreve n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après une rotation de mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — Cloudreve n'a pas de base de données SQL (par exemple, 90). |

Aucun de ces éléments n'est actif sur ce module. Le moteur est fixé à `NONE` par la configuration partagée,
ce qui correspond à ce que lit foundation ; `database_type` sur le formulaire alimente uniquement les
protections au moment du plan de foundation, et le module définit également en dur `enable_cloudsql_volume = false`. La base de données
de Cloudreve est le fichier SQLite `/cloudreve/cloudreve.db` situé sur le partage NFS, dont le chemin est écrit
par le point d'entrée dans `conf.ini`.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation = true   # will be refused at plan
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour (Update).** Le plan échoue avec `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0]['env'] if e['name'].startswith(('DB_','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
```

Résultat attendu : aucun socket Cloud SQL parmi les volumes, uniquement le volume NFS (ainsi que ceux éventuellement ajoutés lors du Lab 11),
et des valeurs `DB_*` vides ou absentes. Le chemin `database_type = "NONE"` et ses protections sont
vérifiés sur App_CloudRun.

#### Points de vigilance {#watch-out-for-10}

- `database_password_length` et les paramètres de rotation n'ont aucun effet ici ; les modifier
  n'apporte ni bien ni mal. Le mot de passe administrateur de Cloudreve se modifie au sein de Cloudreve.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs Cloud Run uniques et récurrents aux côtés de Cloudreve,
> dont un qui lit le répertoire de données de Cloudreve sur le partage NFS.

**Vous allez :** ajouter une paire de jobs d'initialisation enchaînés · ajouter un job nocturne qui
rapporte l'utilisation des transferts sur le partage · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés lors du déploiement. Cloudreve ne requiert aucun job d'initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou des tâches de migration. |
| `cron_jobs` | `[]` | Oui | Tâches planifiées récurrentes déployées en tant que jobs Cloud Run (par exemple, pour des instantanés de collecte ou des tâches de maintenance). |

Ce module ne fournit **aucun** job d'initialisation propre, il n'y a donc rien à rappeler : tout
ce que vous listez constitue l'ensemble complet. Un job avec `mount_nfs = true` monte le partage au
même `nfs_mount_path` que celui utilisé par le service, `/cloudreve`.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First job in the chain"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab-first ran'; date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi" },     # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab-second ran after lab-first'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "uploads-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /cloudreve/data/uploads; ls -la /cloudreve"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-uploads-size` ainsi que le déclencheur
Scheduler, et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-uploads-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-uploads-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-uploads-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-second` s'achevant après `lab-first` ;
le planificateur est `ENABLED` avec votre cron ; l'exécution manuelle affiche la taille de `data/uploads`
ainsi qu'un listing comprenant `conf.ini`, `cloudreve.db` et `data`. Le chaînage de jobs, la planification cron et
les montages NFS dans les jobs sont vérifiés sur Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-8}

- Transformez le job cron en sauvegarde : ajoutez le montage `exports` du Lab 11 (`mount_gcs_volumes = ["exports"]`)
  et modifiez la commande en `tar czf /mnt/exports/cloudreve-$(date +%F).tgz -C /cloudreve .`.
  Restaurez l'archive avec `gcloud storage ls "gs://gcs-$SERVICE-exports/"`.
- Définissez `paused = true` sur l'entrée cron et faites un nouvel apply : le job du planificateur
  devient `PAUSED`.

#### Points de vigilance {#watch-out-for-11}

- Conservez les jobs en **lecture seule** (read-only) par rapport à `/cloudreve`. Le service en cours
  d'exécution est le seul auteur de la base de données ; un job qui y écrit entre en concurrence avec
  lui.
- Les jobs d'initialisation exécutent des conteneurs basiques avec votre commande ; ils n'exécutent
  pas Cloudreve ni son point d'entrée.
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Cloudreve, configurer un test de disponibilité qui vous
> contacte par bip, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter et ajuster les sondes de vie · créer un test de disponibilité sur `/` ·
ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active (always-on)
est requise — voir ci-dessous) · **Prérequis :** `min_instance_count >= 1` (par défaut ici) pour le test de
disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Cloud Run. Cloudreve expose / une fois complètement prêt. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Cloudreve sert son interface web sur / (HTTP 200) une fois le serveur démarré ; il n'y a pas d'endpoint de santé séparé. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage (startup). |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité. Utilise / (l'endpoint de vivacité dédié de Cloudreve). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Cloudreve. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4 default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`startup_probe` et `liveness_probe` sont les variables propres de ce module et correspondent à celles qui sont
actives : la configuration partagée les transmet au socle, qui construit les sondes de la révision à
partir de celles-ci. `startup_probe_config` et `health_check_config` (également dans ce groupe) **ne sont pas lues** par le chemin
du socle de ce wrapper — les modifier ne change rien. (La description de `health_check_config` qualifie `/`
d'"endpoint de vivacité dédié de Cloudreve" ; il s'agit de l'interface web.)

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique
d'alerte, puis déploie une nouvelle révision pour la modification de sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/`
ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ;
une politique `$SERVICE-request-volume`. Dans la console, **Monitoring → Uptime checks** (tests de disponibilité)
indique que le test réussit depuis plusieurs régions en quelques minutes. Le câblage des sondes, du
test de disponibilité et des alertes est vérifié sur App_CloudRun ; le fait que `/` réponde par
200 sur cette image provient du run de référence.

#### Pour aller plus loin {#explore-further-9}

- Définissez `min_instance_count = 0` et faites un nouvel apply : le test de disponibilité est supprimé. C'est
  voulu — un test effectué sur un service à mise à l'échelle à zéro (scale-to-zero) signale soit qu'il
  est arrêté pendant son sommeil, soit le maintient éveillé et le facture silencieusement comme
  toujours actif.
- Modifiez `startup_probe_config` ou `health_check_config` et observez l'absence de changement sur la révision — confirmant
  ainsi quels champs sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité sur `/healthz` : le frontal de Cloud Run répond lui-même à
  cet emplacement, de sorte qu'un test externe échouerait indéfiniment alors même que le service est en
  bonne santé.
- La sonde de démarrage (startup) autorise environ 115 secondes (15 s de délai plus 10 échecs espacés de
  10 s). Un partage NFS long à monter, ou une base de données sur le mauvais système de fichiers, se
  manifeste d'abord ici par `STARTUP HTTP probe failed 10 times consecutively` — consultez le journal de révision avant d'augmenter cette valeur.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans
  l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

---

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a bien été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour le VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien en externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai (true), les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active Cloud Audit Logs en détail pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque le VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-10}

- Lisez le secret créé par le lab 6 (`gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.
- Vérifié sur App_CloudRun (relecture de la configuration d'audit, et VPC-SC signalé comme ignoré dans un projet sans organisation).

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de sa première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, le VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-13}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une
   modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Effectuer une sauvegarde avant des modifications risquées** en archivant `/cloudreve` depuis le partage NFS (Lab 13, *Explore further*). Il n'y a pas de base de données Cloud SQL pour cette application ; le job nocturne de sauvegarde des fichiers (lab 7) archive le même dossier dans le bucket de sauvegardes.

6. **Surveiller les quotas régionaux.** Un service toujours actif (always-on) monopolise le quota de processeur (CPU) Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** (Lab 4) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et consultez le nombre de requêtes,
   la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur
   et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et consultez Alerting → Policies.

3. **Parcours de démarrage** — chaque démarrage consigne `[cloudreve-entrypoint]` lignes ; un démarrage qui consigne à nouveau `Admin password` a recréé la base de données (Task 2).

4. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics
au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses
   journaux pour y détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` ou une sonde de disponibilité (readiness) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le front-end tel que `/healthz`), ou 404 d'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de soupçonner l'application.
- **La révision n'est jamais prête, `STARTUP HTTP probe failed` :** vérifiez que le volume NFS est monté sur `/cloudreve` (Task 2, step 5) et que la VM NFS est `RUNNING` (Lab 9). `OutOfOrderError` par rapport à `cloudreve.db-journal` dans le journal signifie que la base de données est sur GCS Fuse — `enable_nfs` a été désactivé (Lab 11).
- **Un nouveau mot de passe administrateur apparaît dans le journal et les anciens comptes ont disparu :** la base de données a été recréée sur un répertoire vide — `nfs_mount_path`, `nfs_instance_name` ou `application_name` a changé. Les anciennes données sont toujours sur l'ancien chemin ou serveur.
- **Un fichier est répertorié mais ne peut pas être téléchargé (`Failed to read file data`) :** le téléversement a atterri en dehors du partage. Le point d'entrée lie `uploads` et `avatar` à `/cloudreve/data/` ; vérifiez sa ligne de journal `uploads/avatar -> /cloudreve/data` sur la révision actuelle.
- **Le partage et les liens directs pointent vers `http://localhost/…` :** Cloudreve génère les liens à partir de son paramètre d'URL de site, qui est initialisé lors du premier démarrage et n'est pas défini par le module. Définissez l'URL du site sur `$SERVICE_URL` (ou le nom d'hôte de votre équilibreur de charge) dans les paramètres d'administration de Cloudreve.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
  À part le job de sauvegarde des fichiers `$SERVICE-files-export` (Lab 7) et les propres jobs de configuration du socle, tout job listé est un job que vous avez ajouté (Lab 13).
- **Échec du test de disponibilité (uptime check) sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur l'IAP, la barrière (fence), une seconde instance, du SQL personnalisé ou la rotation des mots de passe :** lisez le message — ces protections se déclenchent avant toute modification (Labs 2, 4, 5, 9, 12).
- **Échec de la construction ou de la mise en miroir de l'image :** examinez l'historique de Cloud Build pour le journal
   du build ayant échoué sous Cloud Build → History.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et
   assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière active, toute identité extérieure à `fence_administrators` se voit refuser l'accès par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est épuisé par les services toujours actifs ; réduisez la voilure des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître
les pièges spécifiques à certains paramètres.

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de **Trash** (corbeille) (**Delete** (supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, les buckets GCS, tous les jobs Cloud Run que vous avez ajoutés et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le serveur NFS partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments qui n'appartiennent pas au module — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP libère encore les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** (supprimer).

---

### Notes propres à Cloudreve pour les tâches 3 à 6 {#cloudreve-specific-notes-for-tasks-36}

- **Mise à niveau de Cloudreve.** Définissez `application_version` sur un tag exact `3.x` (Lab 3) ; l'image est reconstruite et la nouvelle révision ouvre la même base de données sur le partage. Archivez d'abord `/cloudreve` (Lab 13) — un changement de schéma ne peut pas être annulé par un retour arrière (rollback) de la révision. Passer à une version majeure avec une disposition des données différente dépasse ce que ce module prend en charge.
- **Mot de passe administrateur.** Il est généré une seule fois, lors du premier démarrage sur un répertoire vide, et affiché dans les logs. Modifiez-le dans Cloudreve ; rien dans Secret Manager ne le stocke.
- **Avant de supprimer,** archivez `/cloudreve` si vous souhaitez conserver les fichiers (Lab 13). Le fait que le répertoire de données sur le serveur NFS partagé soit supprimé ou non avec le déploiement est déterminé par le teardown du socle, et non par ce module ; vérifiez le partage par la suite avec un job ponctuel qui liste l'export NFS plutôt que de supposer l'un ou l'autre.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. (ex. : "Cloudreve Cloud Run : Déployez le stockage cloud auto-hébergé Cloudreve sur Google Cloud Run.") |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms de variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. (ex. : 50) |
| `require_credit_purchases` | voir `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsqu'il est vrai (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service à emprunter (impersonation) lors de l'appel des API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants du runner. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | voir `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy. Cloudreve n'utilise pas Cloud SQL — cela doit rester faux. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | voir `[]` | Oui | Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | voir `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal en tant que `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | voir `"crappdb"` | Oui | **Inerte.** La base de données porte toujours le nom de `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | voir `"crappuser"` | Oui | **Inerte.** L'utilisateur porte toujours le nom de `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | **Non lu par ce wrapper.** La description du service provient de `description` (Lab 3). |
| `backup_file` | voir `"backup.sql"` | **Non** | Un simple **nom de fichier** que le socle importerait ; transmis par `main.tf` ; un import restaure une archive de fichiers uniquement dans un nouveau site (Lab 7). |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | voir `""` | Oui | URI d'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | voir `"custom"` | Oui | **Non lu par ce wrapper.** La configuration partagée fixe la source de l'image à `custom` : Cloud Build compile le Dockerfile du module `FROM cloudreve/cloudreve` avec son wrapper de point d'entrée. |
| `container_resources` | voir `variables.tf` | Oui | **Non lu par ce wrapper.** Les limites du conteneur proviennent de `cpu_limit` et `memory_limit` (Lab 4). |
| `db_password_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | voir `false` | Oui | Idem ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | voir `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | voir `false` | Oui | Active la configuration Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Si défini sur true et que redis_host est laissé vide, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. Définissez redis_host explicitement pour vous connecter à une instance Redis dédiée telle que Memorystore. DÉFINI PAR DÉFAUT À FALSE : Cloudreve n'utilise pas Redis. Cloudreve_Common ne contient AUCUNE référence à Redis, et le point d'entrée écrit uniquement une section [Database] dans conf.ini — Cloudreve configure Redis via conf.ini, et non via ces variables d'environnement, de sorte que rien ne les lit. Mesuré en direct avec enable_redis = true : REDIS_HOST n'a pas du tout été injecté et NFS_SERVER_IP était VIDE, car enable_nfs est faux par défaut et c'est la VM NFS qui héberge le Redis vers lequel ce paramètre pointe, de sorte que le repli documenté sur l'IP du serveur NFS ne pouvait pas fonctionner non plus. |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'au délai d'expiration externe du build. Définissez-le au moins sur le temps d'attente du job multiplié par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | voir `{}` | Oui | ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | voir `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'il est appelé depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | voir `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | voir `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | voir `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche de texte par trigramme), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | voir `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que cette valeur est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois définie, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `redis_host` | voir `""` | Oui | Hôte Redis explicite (par exemple une IP Memorystore). Memorystore n'est jamais découvert automatiquement. |
| `redis_port` | voir `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | voir `""` | **Non** | Cibler une instance spécifique au lieu de la découverte. |

<!-- translated-from: docs/labs/Cloudreve_CloudRun.md @ ce7fdd13 sha256:85e215b3c0eb -->

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Cloudreve sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version`, puis tracer la nouvelle image et la révision générées |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le processeur et la mémoire pour les transferts de fichiers, comprendre pourquoi la formule refuse une deuxième instance, et choisir entre une instance chaude et la mise à l'échelle à zéro (scale-to-zero) |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant Cloudreve — et observer l'impact sur les liens de partage |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, voir une variable nommée d'après un identifiant être déplacée automatiquement dans Secret Manager, puis attribuer des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Découvrir le contenu de la sauvegarde planifiée lorsqu'il n'y a pas de base de données Cloud SQL, comprendre l'effet d'une importation de sauvegarde ici, et identifier l'emplacement des données réelles de Cloudreve |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et consulter la politique associée ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Conter le refus par le plan du SQL personnalisé, puis épingler ou découvrir le serveur NFS qui héberge les données de Cloudreve |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer Cloudreve derrière un équilibrage de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajouter un bucket et un point de montage GCS Fuse à côté du partage NFS, et prouver que les fichiers importés et la base de données survivent à une nouvelle révision |
| Lab 12 — Backend de base de données | Confirmer que Cloudreve utilise sa propre base de données SQLite plutôt que Cloud SQL, et voir le plan refuser la rotation des mots de passe |
| Lab 13 — Jobs et tâches planifiées | Ajouter vos propres jobs d'initialisation ainsi qu'un job planifié qui indique l'espace utilisé par les imports sur le partage NFS |
| Lab 14 — Observabilité et santé | Ajuster les sondes, créer un test de disponibilité et une politique d'alerte personnalisée |
| Lab 23 — Contrôles de service VPC et journalisation d'audit | Activer la journalisation d'audit détaillée, tenter de configurer un périmètre VPC-SC, puis vérifier s'il a réellement été créé |
