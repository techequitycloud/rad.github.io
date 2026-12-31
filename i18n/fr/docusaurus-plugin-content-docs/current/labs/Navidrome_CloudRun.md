---
title: "Navidrome sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Navidrome sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Navidrome_CloudRun.md @ ce7fdd13 sha256:c0b512b87b8f -->

# Navidrome sur Cloud Run — Guide de lab {#navidrome-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Navidrome_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 25 à 35 minutes, dont la plus grande partie d'attente pour le premier
apply ; chaque lab thématique 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 6 à 7 heures.

Navidrome est un serveur de streaming musical auto-hébergé et compatible Subsonic : il analyse une bibliothèque musicale, propose un lecteur web et répond à l'API Subsonic utilisée par les clients mobiles et de bureau. Le module **Navidrome on Cloud Run** le déploie sous la forme d'un service unique Cloud Run v2 (gen2) écoutant sur le port 4533. L'image est un wrapper d'une ligne construit `FROM deluan/navidrome` (épinglé à `0.54.5` lorsque `application_version` est `latest`) afin que le socle puisse le construire et le stocker dans Artifact Registry. Navidrome ne nécessite **aucun Cloud SQL** : l'intégralité de son état — une base de données **SQLite** intégrée (`navidrome.db`), le cache de métadonnées et les pochettes d'albums — réside sous `ND_DATAFOLDER = /data`, et le module y monte le **partage NFS partagé** du tenant (`enable_nfs = true`, `nfs_mount_path = "/data"`). La musique elle-même est lue depuis `ND_MUSICFOLDER = /music`, que le module ne provisionne **pas** : vous fournissez vous-même une bibliothèque (Lab 11). Une seule instance est maintenue en cours d'exécution et jamais plus d'une (`min_instance_count = max_instance_count = 1`) car la base de données possède un écrivain unique. Avec `enable_admin_password = true` (valeur par défaut), le module génère un mot de passe de 24 caractères dans Secret Manager et l'injecte en tant que `ND_DEVAUTOCREATEADMINPASSWORD`, de sorte que Navidrome crée son utilisateur `admin` au premier démarrage au lieu de laisser l'assistant de première configuration ouvert. Il n'y a pas de jobs d'initialisation ni de Redis. Tout le reste — réseau, identité, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités de lecteur et de bibliothèque de Navidrome. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Tronçon principal (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion avec le mot de passe administrateur généré. Tout le monde effectue cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière. Trois groupes (7, 9 et 12) concernent principalement une base de données Cloud SQL que cette application n'utilise pas ; ces labs montrent ce que font les garde-fous à la place.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Navidrome avec les valeurs par défaut, se connecter en tant que `admin` avec le mot de passe généré et trouver chaque ressource créée | 25 à 35 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des labels de coût, et exécuter Navidrome sous son propre compte de service au lieu de celui partagé par le tenant | 20 à 25 min | Non | Barrière uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire pour les scans de la bibliothèque, comprendre pourquoi le module conserve une instance et choisir entre une instance warm et le scale-to-zero | 25–35 min | Oui, lorsqu'une instance est maintenue warm | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, voir le plan refuser une URL publique sans le mot de passe généré et placer la connexion Google devant Navidrome | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que la sauvegarde planifiée archive pour une application sans Cloud SQL, ce que fait un import de sauvegarde ici et où résident les données réelles de Navidrome | 15 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Voir le plan refuser du SQL personnalisé, et épingler ou découvrir le serveur NFS qui héberge les données de Navidrome | 15–20 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Navidrome derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Monter une bibliothèque musicale à `/music` à partir d'un bucket, et prouver que la base de données sur le partage NFS survit à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer que Navidrome utilise sa propre base de données SQLite plutôt que Cloud SQL et voir le plan refuser la rotation du mot de passe | 15 min | Non | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation et un job planifié qui rapporte la taille des données de Navidrome sur le partage NFS | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes `/ping`, créer un test de disponibilité et une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Navidrome depuis la plateforme RAD, vous connecter avec le mot de passe administrateur généré par le module
  et localiser chaque ressource provisionnée par le module.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket ou la politique déployés.
- Expliquer où résident la base de données et la bibliothèque musicale de Navidrome, et prouver que la base de données survit à une
  nouvelle révision.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le serveur NFS partagé, Artifact Registry
  et les comptes de service partagés dont dépend ce module — Navidrome lui-même n'a besoin d'aucune
  instance Cloud SQL). Vous n'avez pas besoin de déployer cela vous-même au préalable : la
  plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne
  avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple
`navidromedemo1a2b3c4d`) et les ressources associées à l'application portent un nom dérivé : le bucket de stockage est
`gcs-$SERVICE-storage`. Le secret du mot de passe administrateur se nomme
`secret-<application_name><tenant_id><hash>-<application_name>-admin-password`, où ce hachage est
un hachage différent propre à l'application. Vous devez donc le rechercher à l'aide d'un filtre (tâche 2). La tâche 1 définit `SERVICE` et
`SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply vert prouve seulement que Terraform a terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'end-point. Des tests de groupe sur le socle (foundation) appelé par ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Navidrome (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme build l'image avec Cloud Build (l'image Navidrome amont, inchangée),
   crée le bucket `storage` et le secret du mot de passe administrateur, et démarre le service avec le
   partage NFS du tenant monté sur `/data`. Lors de son premier démarrage, Navidrome crée sa base de données SQLite
   sur le partage et, la variable de mot de passe étant définie, l'utilisateur `admin`. Il n'y a pas de Cloud
   SQL ni de job d'initialisation, donc un premier déploiement consiste principalement en le build de l'image : environ **10 à 20
   minutes**, plus longtemps si `Services_GCP` doit être provisionné au préalable. Le serveur NFS partagé doit être
   en cours d'exécution pour que le partage puisse être monté.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~navidrome" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~navidrome-admin-password" --format="value(name)"
   ```

La configuration de référence avec les valeurs par défaut : 1 vCPU / 1 Go, une instance maintenue warm et jamais plus d'une
(`min_instance_count = max_instance_count = 1`), gen2, trafic entrant public
(`ingress_settings = "all"`, que le plan n'accepte que parce que `enable_admin_password = true`),
le partage NFS sur `/data`, rien sur `/music`, pas de Redis, pas de Cloud SQL. Le bucket
`gcs-$SERVICE-storage` est créé mais **non monté** lorsque NFS est actif — la configuration partagée
le monte sur `/data` uniquement lorsque `enable_nfs = false`, ce qui replace la base de données SQLite
sur GCS Fuse (lab 11).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ping"     # expect 200
   ```

   `/ping` est le chemin public et non authentifié appelé à la fois par le démarrage et par la sonde de vivacité. Il
   a renvoyé 200 sur la révision fixe lors du run de référence.

2. **Première connexion.** Lisez le mot de passe généré depuis Secret Manager :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~navidrome-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL`, connectez-vous en tant que **`admin`** avec ce mot de passe et modifiez-le dans les paramètres
   utilisateur. Navidrome ne lit `ND_DEVAUTOCREATEADMINPASSWORD` que lorsque sa base de données ne contient **aucun utilisateur
   pour l'instant**, ce secret est donc un identifiant de premier démarrage : après avoir changé le mot de passe, ou dès qu'un
   utilisateur existe, le secret ne correspond plus à rien. Avec `enable_admin_password = false`,
   Navidrome affiche à la place un assistant de création d'administrateur (*create admin*) à quiconque ouvre l'URL en premier — terminez-le
   vous-même immédiatement. (Déduit du code : l'enregistrement de test ne comprend pas de connexion.)

3. **Prouvez que la base de données se trouve sur le partage.** Lisez les volumes et les variables du dossier de données que le
   module a configurés :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "containerPort|mountPath|nfs:|server:|path:|ND_|minScale|maxScale"
   ```

   Attendu : `containerPort: 4533`, un seul volume — NFS — monté sur `/data`, `ND_DATAFOLDER`
   `/data`, `ND_MUSICFOLDER` `/music`, `ND_PORT` `4533`, `minScale: '1'` et `maxScale: '1'`. C'est
   la configuration de la révision fixe du baseline. Aucun volume GCS Fuse ne doit apparaître sur `/data`.

4. **Vérifiez l'absence d'erreurs de stockage.** Une base de données sur un système de fichiers sans verrouillage génère des erreurs d'écriture
   GCS Fuse, et non une sonde en échec :

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"OutOfOrderError\"" \
     --project="$PROJECT" --freshness=1d --limit=5 --format="value(timestamp,textPayload)"
   ```

   Attendu : néant. Le baseline a détecté ces erreurs sur la disposition GCS Fuse d'origine et plus aucune
   après le passage à NFS.

5. La bibliothèque est vide : rien n'est monté sur `/music` tant que vous n'en ajoutez pas un dans le Lab 11.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Navidrome sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "media" } # lowercase keys/values
dedicated_service_account_id = "navidrome-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: navidrome-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~navidrome-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Navidrome still works under the new identity (the NFS share is reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ping"   # expect 200
```

Reconnectez-vous ensuite en tant que `admin` : l'utilisateur réside dans la base de données SQLite sur le partage NFS, de sorte qu'une
connexion réussie prouve que la nouvelle identité y accède toujours. Vérifié sur
App_CloudRun (le groupe 2 contient du code du socle appelé sans modification par ce module).

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la règle IAM du secret admin-password pour voir l'attribution spécifique au secret :
  `gcloud secrets get-iam-policy "$SECRET" --project="$PROJECT"` (`SECRET` de la Tâche 2).
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` a posteriori réaffecte chaque job et le service ; effectuez cette opération
   pendant une période creuse. La vider ramène Navidrome sur le compte partagé.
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

> **Objectif :** modifier le nom et la version de l'application, suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision, et comprendre ce que le mot de passe administrateur généré contrôle ou non.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quels noms ne doivent jamais changer · découvrir le comportement de `enable_admin_password` après le premier démarrage.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"navidrome"` | **Non** | Identifiant interne du service Navidrome. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre, de 1 à 20 caractères alphanumériques minuscules ou tirets. (ex. 'navidrome', 'navidrome-prod') |
| `application_display_name` | `"Navidrome Music Server"` | Oui | Nom explicite affiché dans l'interface de la plateforme et la console Cloud Run. (ex. 'Navidrome Music Server') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement. (ex. 'Self-hosted music streaming server') |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker Navidrome. Utilisez 'latest' pour la version la plus récente ou épinglez une version spécifique. (ex. 'latest', 'v1.9.0') |
| `enable_admin_password` | `true` | **Non** | Génère un mot de passe administrateur aléatoire, le stocke dans Secret Manager et l'injecte sous forme de ND_DEVAUTOCREATEADMINPASSWORD pour que Navidrome crée automatiquement l'utilisateur `admin` au premier démarrage. Lorsque cette option est fausse, créez le premier administrateur via l'assistant web du premier lancement. Recommandé pour tout déploiement accessible en dehors du VPC du service. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Navidrome (lab)"                # free text, safe to change any time
description              = "Lab: family music library"      # becomes the Cloud Run service description
application_version      = "0.54.5"                         # was "latest" — a new tag forces a new build + revision
```

`description` est la variable propre à ce module : la configuration partagée la transmet au socle
en tant que description de l'application, qui est inscrite sur le service Cloud Run. Le paramètre
`application_description` du socle (Annexe) n'est pas lu par ce wrapper. `application_version` atteint
le Dockerfile en tant qu'argument de build `NAVIDROME_VERSION` ; `latest` est traduit en le tag `0.54.5`
épinglé pour le build, de sorte que passer de `latest` à `0.54.5` compile la même release sous un
tag honnête. Les tags d'image de Navidrome n'ont pas de préfixe `v` — l'exemple `'v1.9.0'` de la description n'est
pas un tag Navidrome.

`enable_admin_password` est également la propre variable de ce module et n'est pas modifiée dans ce lab : lisez
*Attention à* en premier.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version exécute Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/navidrome:0.54.5 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 0.54.5

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# The password reaches the revision as a Secret Manager reference, not a literal
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -A4 ND_DEVAUTOCREATEADMINPASSWORD
```

Vous pouvez toujours vous connecter avec le mot de passe défini à la tâche 2 — la base de données réside sur le partage NFS,
et non dans la révision. La montée de version est vérifiée sur App_CloudRun (nouveau build et nouvelle révision).

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et réappliquez : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute à partir du tag. Lisez plutôt le **digest** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.
- Navidrome journalise sa version au démarrage ; comparez-la avec le tag :
  `gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep -i version`.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans chaque nom de ressource ; toute modification crée un service flambant neuf doté d'un répertoire de données flambant neuf sur le partage, si bien que Navidrome démarre avec une base de données vide et un nouveau mot de passe administrateur.
- **`enable_admin_password` n'a d'importance qu'au premier démarrage.** Navidrome crée l'utilisateur `admin` à partir de `ND_DEVAUTOCREATEADMINPASSWORD` uniquement tant que sa base de données ne comporte aucun utilisateur. Désactiver la variable (**off**) par la suite détruit le secret mais laisse l'utilisateur `admin` existant et son mot de passe intacts — et le plan le refuse tant que `ingress_settings = "all"` (Lab 5). L'activer (**on**) après un premier démarrage sans cette variable crée un secret que Navidrome ignore, car un utilisateur existe déjà. Ce drapeau n'est pas sûr pour les mises à jour pour cette raison.
- Le mot de passe est généré une seule fois ; rien ne le fait pivoter, et le modifier dans l'interface de Navidrome ne met pas à jour le secret. Considérez le secret comme un identifiant *initial* uniquement.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Navidrome Music Server"` et le paramètre `description` par défaut. Conserver `application_version = "0.54.5"` est sans conséquence (il s'agit de la même release que celle construite par `latest`) ; le rétablir à `latest` déclenche un nouveau build.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Navidrome pour l'analyse de sa bibliothèque, comprendre pourquoi le module conserve exactement
> une seule instance (et que le plan ne l'impose pas), et choisir délibérément entre une instance
> chaude et la mise à l'échelle à zéro (scale-to-zero).

**Vous allez :** augmenter le CPU/la mémoire et le délai d'expiration des requêtes · comprendre pourquoi une deuxième instance n'est pas sûre ·
tester le scale-to-zero et chronométrer le démarrage à froid (cold start).
**Durée :** 25 à 35 min · **Coût :** la valeur par défaut maintient une instance active ; une taille supérieure facture davantage
pendant son exécution · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Navidrome. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, « 1000m », « 2000m »). |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Navidrome analyse la bibliothèque et maintient son index de recherche en mémoire ; dimensionnez en fonction de la bibliothèque. (par ex. '512Mi', '1Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité. Navidrome est un serveur à écrivain unique (SQLite intégré) ; maintenez à 1. (par ex. 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Navidrome écrit dans une base de données SQLite intégrée ; maintenez à 1 pour la cohérence des données. (par ex. 1) Un seul conteneur au maximum s'exécute, même avec une valeur supérieure. |
| `container_port` | `4533` | Oui | Port TCP sur lequel le conteneur Navidrome écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. Par défaut à 4533 (interface Web Navidrome / API Subsonic). (par ex. 4533) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant le renvoi d'une erreur 504 (timeout). Plage valide : 0 à 3600 (par exemple, 300). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run (par exemple, &#123; "run.googleapis.com/ingress" = "internal" }). |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource de service Cloud Run (par exemple, &#123; category = "production", tier = "database" }). |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur Navidrome dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le HTTP/1.1 standard, ou 'h2c' pour le HTTP/2 en clair (requis pour le gRPC de Navidrome). (par ex. 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — Navidrome n'a pas de base de données Cloud SQL. |

`cpu_limit` et `memory_limit` sont les variables propres à ce module : la configuration partagée les
convertit en limites de ressources du conteneur (le `container_resources` du socle dans l'Annexe
n'est pas lu par ce wrapper). `min_instance_count`, `max_instance_count` et `container_port`
transitent également par la configuration partagée ; le wrapper écrit `container_port` par-dessus
le 4533 de la configuration, tandis que `ND_PORT` reste `4533` — ainsi, modifier uniquement le port
pointe Cloud Run vers un port sur lequel Navidrome n'écoute pas. Navidrome n'a pas d'interface gRPC (gardez
`container_protocol = "http1"`), et ce module ne déclare pas `cpu_always_allocated`, donc la
facturation du CPU basée sur les requêtes du socle s'applique.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit          = "2000m"   # 2 vCPU: faster library scans and transcoding
memory_limit       = "2Gi"     # room for a larger library's index
timeout_seconds    = 900       # long streams and downloads over one request
min_instance_count = 1         # the default: no cold start
max_instance_count = 1         # the default — keep it
service_labels     = { tier = "media" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`timeoutSeconds: 900`, plus votre libellé (label) et votre annotation. Le dimensionnement et le scaling sont vérifiés sur
App_CloudRun.

#### Pour aller plus loin {#explore-further-2}

- **Pas de protection contre les écrivains multiples.** Contrairement à certains modules SQLite, celui-ci ne refuse pas
  `max_instance_count = 2` au moment du plan — sa seule vérification est `min_instance_count <=
  max_instance_count` (essayez `min_instance_count = 2`, `max_instance_count = 1` pour voir cette erreur).
  Une deuxième instance ouvrirait le même `navidrome.db` sur le partage. Ne l'appliquez pas.
- **Scale-to-zero.** Définissez `min_instance_count = 0`, appliquez, laissez le service inactif pendant 20 minutes,
  puis chronométrez une requête : `time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ping"`. La
  première requête subit un démarrage à froid (montage de NFS et ouverture de la base de données) ; les suivantes non.
  Lorsqu'aucune instance n'existe, l'analyseur de bibliothèque intégré de Navidrome ne s'exécute pas non plus, de sorte que la nouvelle
  musique n'apparaît qu'après le démarrage suivant ou une analyse manuelle. Non mesuré sur ce module.
- **Fractionnement du trafic (traffic splitting)** (à lire, ne pas exécuter sur des données importantes). `traffic_split` maintient
  deux révisions actives en même temps, c'est-à-dire deux instances ouvrant le même fichier SQLite sur le partage.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester à 4533 — `ND_PORT` est fixé à 4533 et les sondes appellent ce port.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `memory_limit` inférieur à 512Mi est rejeté par Cloud Run gen2.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14.

#### Rétablir {#revert-2}

```hcl
cpu_limit          = "1000m"
memory_limit       = "1Gi"
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
traffic_split      = []
service_labels     = {}
service_annotations = {}
```

Le retour arrière (revert) crée une révision supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Navidrome, voir le plan refuser
> une URL publique sans le mot de passe administrateur généré, et exiger une connexion Google avant que quiconque
> ne voie la page de connexion de Navidrome.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · soumettre un ingress public sans le
mot de passe généré et lire l'erreur du plan · choisir un mode d'egress · lire (ou appliquer) IAP et voir
les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration
externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la
Cloud Console (APIs & Services -> Écran de consentement OAuth) — gcloud ne peut plus en créer un sur les
nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'all' pour un accès Internet public (nécessaire pour accéder directement à l'interface Web), 'internal' pour un accès VPC uniquement, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle le trafic sortant routé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918 ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP (ex. : ['group:engineering@example.com']). |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise sur place (in-place), environ 2 minutes. Aucun changement de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/ping" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/ping` renvoie 200. Vérifié sur App_CloudRun (l'ingress, l'egress et IAP sont du code du socle).

#### Pour aller plus loin {#explore-further-3}

- **La protection de l'URL publique (vérification propre à ce module).** Avec `ingress_settings = "all"`, définissez
  `enable_admin_password = false` et soumettez. Le plan échoue avec l'erreur *Setting ingress_settings =
  'all' (public internet access) without enable_admin_password = true leaves the Navidrome
  first-run wizard open to whoever reaches it first*, et rien ne change. La vérification ne lit que
  `ingress_settings` : Cloud Armor ou CDN (Lab 10) publient également le service via un équilibreur de charge
  public, et la vérification ne les examine pas. *Code uniquement* sur ce module.
- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ping"` non authentifiée
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Navidrome.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  le service agent d'IAP comme invoker et aucun `allUsers`.
- **Règles de sécurité sans marque :** configurez `enable_iap = true` sans utilisateur ou dans un projet sans écran de consentement. Le plan échoue avant toute modification. C'est délibéré : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Navidrome inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Navidrome (par exemple, les recherches de pochette d'album et d'informations sur l'artiste, si vous les activez) via le VPC et Cloud NAT. Le trafic NFS utilise déjà le VPC dans les deux modes. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'appelant manquante ; la page 404 propre à Navidrome = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une étape de connexion en amont de Navidrome ; Navidrome requiert toujours sa propre authentification derrière celle-ci.
- IAP s'applique à **chaque** requête, y compris l'API Subsonic (`/rest/…`). Les clients Subsonic mobiles et de bureau ne peuvent pas finaliser une connexion Google ; IAP convient donc à une équipe utilisant uniquement un navigateur, et non à une bibliothèque que l'on diffuse depuis une application mobile.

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
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte brut injectées dans la révision Cloud Run (par exemple, &#123; ND_LOGLEVEL = "info" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet la fin de la réplication globale de Secret Manager. Plage valide : 0 à 300 (ex. : 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (ex. : '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation limitant l'emplacement) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Définissez ensuite :

```hcl
environment_variables = {
  ND_LOGLEVEL  = "debug"                # plain configuration Navidrome reads (ND_* variables)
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
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "ND_LOGLEVEL|LAB_PASSWORD|API_KEY"
# expect ND_LOGLEVEL with a plain value; LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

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
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name)" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le paramètre `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification ; rien ne fait pivoter de valeur. Navidrome n'a pas de mot de passe Cloud SQL, donc `enable_auto_password_rotation` (Lab 12) ne s'applique pas.
- Navidrome est configuré par les variables d'environnement `ND_*`, ce groupe modifie donc bel et bien l'application : `ND_LOGLEVEL = "debug"` devrait rendre les logs du service sensiblement plus verbeux après le démarrage de la nouvelle révision (non mesuré sur ce module). Vos entrées sont fusionnées **par-dessus** celles du module, si bien qu'une entrée nommée `ND_DATAFOLDER`, `ND_MUSICFOLDER` ou `ND_PORT` remplace silencieusement le chemin des données, le chemin de la bibliothèque ou le port défini par le module — ne les surchargez pas. L'injection elle-même est vérifiée sur App_CloudRun.
- Le mot de passe administrateur généré est déjà une variable adossée à un secret (`ND_DEVAUTOCREATEADMINPASSWORD`) ; vous n'avez pas besoin de l'ajouter ici.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre ce que ce groupe fait pour une application dont la base de données est un fichier SQLite intégré, apprendre ce que fait l'importation d'une sauvegarde ici et découvrir ce que la sauvegarde contient.

**Vous allez :** trouver le planificateur de sauvegarde et le job de sauvegarde des fichiers · lire ce que fait l'importation d'une sauvegarde sur ce site · localiser la base de données de Navidrome.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver (ex. : '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job unique d'import de sauvegarde lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive (ex. : 'gcs'). |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'identifiant de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde (ex. : 'tar'). |

Ce que cela fait ici, d'après le code :

- Le job `db-export` du socle sauvegarde une **base de données Cloud SQL**. Il n'est créé que lorsque le socle en trouve une pour cette application et, avec `database_type = "NONE"` (fixé par la configuration partagée), il ne recherche aucun moteur. Étant donné que ce site possède un dossier sur le partage NFS, le socle crée plutôt le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à `backup_schedule`. Le job écrit `backups/backup-<time>.tar.gz` dans le bucket `gcs-$SERVICE-backups` : `nfs_files/` contient chaque fichier sous `/data`, lu pendant que Navidrome s'exécute (comme après une coupure de courant), et `sqlite_copies/` contient une copie de chaque fichier de base de données SQLite que le job a ouvert et vérifié. Les fichiers de `gcs-$SERVICE-storage` sont copiés vers `files/storage/` du bucket de sauvegardes. `backup_retention_days` correspond à la durée de conservation des archives par le job : une fois qu'une nouvelle archive est complète, il supprime celles qui sont plus anciennes que ce nombre de jours, tout en conservant toujours les trois plus récentes.
- `enable_backup_import = true` n'est plus refusé au moment du plan (il l'était avant l'existence de la sauvegarde des fichiers). La mise à jour crée le job `$SERVICE-files-import` et l'exécute. Le job restaure une archive uniquement dans un nouveau site dont le dossier sur le partage NFS ne contient aucun fichier.
- **`backup_uri` est inerte.** Sa description indique qu'il est transmis en tant que `backup_file`, mais `main.tf` transmet la variable d'annexe `backup_file`, et non `backup_uri`. Rien ne lit `backup_uri`.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à configurer : le job de sauvegarde des fichiers et son planning existent dès le socle de base. Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant que la sauvegarde des fichiers n'existe, le plan refusait cette action avec `enable_backup_import = true requires database_type to be set to a valid
database engine (not "NONE")`. Désormais, la mise à jour créerait `$SERVICE-files-import` et l'exécuterait ; `/data` contenant déjà des fichiers, le job s'arrête avec une erreur et ne modifie rien, provoquant l'échec de la mise à jour. Pour restaurer, déployez un nouveau site et suivez le [guide App_CloudRun](../modules/App_CloudRun.md) (`backup_source = "gcs"`, `backup_file =
"backups/backup-<time>.tar.gz"`). *Lu à partir du code du socle ; non exécuté sur Navidrome.*

#### Étape 2 — Appliquer {#step-2--apply-5}

Aucune mise à jour n'est nécessaire pour ce lab.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (no …-db-export job)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

L'archive contient tout ce qui se trouve sous `/data` sur le partage NFS : `navidrome.db` (avec ses fichiers compagnons `-wal`/`-shm` lorsqu'ils sont présents), le cache et les pochettes d'album. Votre bibliothèque musicale vous appartient et réside là où vous avez monté `/music` (Lab 11). Le Lab 13 crée un job planifié capable de lire le répertoire de données. Le job de sauvegarde des fichiers est du code du socle (`App_CloudRun/files_backup.tf`) ; sa présence avec `database_type = "NONE"` relève du *code uniquement* sur Navidrome — lisez les deux commandes de liste ci-dessus plutôt que de vous fier à cette phrase.

#### Points de vigilance {#watch-out-for-5}

- Une copie de `navidrome.db` réalisée pendant que Navidrome écrit (par exemple lors d'une analyse de la bibliothèque) peut être incohérente. Copiez-la depuis une instance calme, en même temps que ses fichiers `-wal`/`-shm`.
- La suppression du déploiement ne supprime **pas** automatiquement les données : les fichiers résident sur le serveur NFS partagé du tenant, dont `Services_GCP` a la propriété. Vérifiez ce qu'il reste après un nettoyage (Tâche 6).

#### Rétablir {#revert-5}

```hcl
enable_backup_import = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (ex. : 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline managé Google Cloud Deploy. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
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

#### Pour aller plus loin {#explore-further-5}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, c'est-à-dire un Navidrome distinct. Qu'une étape obtienne ou non le montage NFS et le mot de passe généré relève ici du *code uniquement* — lisez les volumes et les variables d'environnement du service de l'étape avant de vous y fier, et ne supposez pas que `dev` et `prod` partagent une base de données.
- Vérifié sur App_CloudRun (relecture de l'autorisation binaire et protections Cloud Deploy au moment du plan) ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et relèvent du *code uniquement* pour ce module.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** voir le plan refuser du SQL personnalisé sur une application dépourvue de base de données Cloud SQL, et contrôler quel serveur NFS héberge les données de Navidrome.

**Vous allez :** soumettre une configuration SQL personnalisée et lire l'erreur du plan · lire quel serveur NFS le service monte et comment `nfs_instance_name` l'épingler.
**Temps :** 15–20 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécuter des scripts SQL personnalisés depuis un bucket GCS. Ne s'applique pas à Navidrome (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Ne s'applique pas à Navidrome. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans GCS. Ne s'applique pas à Navidrome. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL en tant qu'utilisateur root. Ne s'applique pas à Navidrome. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`nfs_instance_name` et `nfs_instance_base_name` comptent dans ce module, car le NFS est activé par défaut et héberge tout ce que Navidrome stocke. Un paramètre `nfs_instance_name` vide découvre automatiquement le serveur NFS partagé fourni par `Services_GCP` ; un nom épingle une VM NFS spécifique ; et `nfs_instance_base_name` nomme la VM que le socle crée lui-même uniquement dans un déploiement autonome sans `Services_GCP`.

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

Attendu : l'adresse `server:` sur la révision est égale à l'IP interne de la VM NFS `Services_GCP`, qui doit être `RUNNING`. La protection du SQL personnalisé est du code du socle (`App_CloudRun/validation.tf`) ; la découverte NFS est vérifiée sur Odoo_CloudRun.

#### Points de vigilance {#watch-out-for-7}

- **Ne pointez pas `nfs_instance_name` vers un autre serveur sur un déploiement en cours d'exécution.** Le répertoire de données se trouve sur l'ancien serveur ; le nouveau point de montage est vide, Navidrome initialise une nouvelle base de données et recrée `admin` à partir du mot de passe généré.
- Si la VM NFS est arrêtée ou en rupture de stock, la révision ne peut pas monter `/data` et ne devient jamais prête.

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Navidrome derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et commute le trafic entrant) · accéder à Navidrome sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer le CDN.
**Temps :** 30–45 min (l'obtention du certificat prend le plus clair du temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true (ex. : ['navidrome.example.com']). |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |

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

# Navidrome through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/ping"                                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/ping?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/ping?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ping"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` vaut `True`, les règles incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URLs de sonde renvoient **403**. Vérifié sur App_CloudRun (l'équilibreur de charge, les règles WAF, la commutation du trafic entrant et la protection du CDN font partie du code du socle).

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `music.<your-domain>` pointant vers `LB_IP`, puis configurez `application_domains = ["music.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le protocole HTTP sur le port 80 redirige vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN sur un élément statique : trouvez-en un dans le code source de la page du lecteur web (`curl -s "https://$LB_HOST/app/" | grep -o 'src="[^"]*"' | head`), puis répétez `curl -sI "https://$LB_HOST/<that-path>" | grep -i -E "age|cache"` plusieurs fois.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, utilisez le nom d'hôte de l'équilibreur de charge ; l'URL `run.app` renvoie l'entrée
  404. Pointez également les clients Subsonic vers le nouveau nom d'hôte.
- L'activation de Cloud Armor publie le service via un équilibreur de charge public même avec `ingress_settings = "internal"` ; la protection par mot de passe de ce module (Lab 5) ne le voit pas, conservez donc `enable_admin_password = true` avant de placer un frontal devant le service.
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

> **Objectif :** doter Navidrome d'une bibliothèque musicale située à `/music` à partir d'un bucket Cloud Storage sans déplacer sa base de données, et prouver que la base de données sur le partage NFS survit à une nouvelle révision.

**Vous allez :** ajouter un bucket et le monter en lecture seule sur `/music` · relire les points de montage · effectuer une opération d'écriture, de redémarrage et de lecture sur la base de données.
**Temps :** 25 min · **Coût :** faible (stockage du bucket pour votre musique) · **Prérequis / configuration externe :** quelques fichiers audio que vous êtes autorisé à copier. Les deux options CMEK créent un anneau de clés et des clés KMS ; elles n'ont pas été exercées sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage Navidrome est créé automatiquement. |
| `enable_nfs` | `true` | **Non** | Monte le volume NFS partagé sur nfs_mount_path (/data). Doit rester sur TRUE sur Cloud Run, qui ne dispose pas de périphérique de bloc : Navidrome conserve sa base de données SQLite (navidrome.db, -wal, -shm) sous ND_DATAFOLDER=/data, et GCS FUSE ne peut pas héberger une base de données SQLite — pas de verrouillage POSIX ou en mémoire partagée, et des écritures en flux nécessitant des ajouts séquentiels alors que SQLite écrit à des décalages arbitraires. Confirmé en direct le 2026-09-12 : avec /data adossé à GCS FUSE, gcsfuse a enregistré BufferedWriteHandler.OutOfOrderError sur les deux fichiers navidrome.db-shm (décalage attendu 0, réel 4095) et navidrome.db-journal (attendu 512, réel 0) — échec des écritures sur les deux fichiers que SQLite utilise pour rendre les écritures atomiques — alors que le service Cloud Run signalait toujours Ready=True. Identique à l'échec de test précédent sur Jellyfin. Le NFS est la solution déjà éprouvée pour cette classe sur Jellyfin, UptimeKuma et Ntfy car il FOURNIT le verrouillage POSIX, et il est sûr ici car min_instance_count et max_instance_count sont tous deux réglés sur 1. Désactiver cette option rétablit /data sur GCS FUSE. La variante GKE n'a besoin de rien de tout cela : elle obtient un véritable PVC en mode bloc via stateful_pvc_enabled. |
| `nfs_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Doit être /data : il s'agit de ND_DATAFOLDER, qui héberge la base de données SQLite, le cache et les illustrations d'albums de Navidrome. L'ancienne valeur par défaut générique /mnt/nfs est un chemin sur lequel Navidrome n'écrit jamais. ND_MUSICFOLDER (/music) n'est délibérément PAS ce chemin — la bibliothèque musicale est en lecture seule et fournie par l'opérateur via gcs_volumes, ce que GCS FUSE gère bien en tant que charge de travail. |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes de système de fichiers via GCS Fuse. Le bucket de stockage Navidrome est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |

Fonctionnement du stockage sur ce module, d'après la lecture du code :

- **`enable_nfs = true` et `nfs_mount_path = "/data"` constituent la persistance.** `/data` est
  `ND_DATAFOLDER`, où Navidrome conserve `navidrome.db`, son cache et ses illustrations d'albums, et le partage est
  monté exactement à cet endroit.
- Tant que NFS est activé, la configuration partagée ne monte **pas** le bucket `storage` ; il est
  créé mais inactif. Avec `enable_nfs = false`, il serait monté sur `/data` via GCS Fuse —
  et le run de référence a mesuré l'impact : `OutOfOrderError` sur les fichiers `-shm` et
  `-journal` de la base de données alors que le service signalait toujours qu'il était prêt. Gardez NFS activé. L'affirmation de la description de `gcs_volumes` selon laquelle le bucket de stockage est « ajouté automatiquement » est fausse lorsque NFS est activé.
- **`/music` vous appartient.** `ND_MUSICFOLDER` est `/music`, et rien n'y est monté par
  défaut. Un montage de bucket en lecture seule est tout indiqué : Navidrome ne fait que lire la bibliothèque, et la lecture de fichiers entiers est ce que GCS Fuse gère bien. Vos entrées `gcs_volumes` sont ajoutées aux propres montages GCS du module ; avec NFS activé, il n'en a aucun. Votre liste est transmise directement au socle, ses `mount_options` sont donc respectés ; un `mount_options` omis prend la liste par défaut du type de la variable.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "music", storage_class = "STANDARD" },   # a new bucket for the library
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "music"
  { name = "music", bucket_name = "", mount_path = "/music", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-music` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.
Copiez ensuite de la musique dans le bucket :

```bash
gcloud storage cp ./my-album/*.mp3 "gs://gcs-$SERVICE-music/Artist/Album/"
```

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|mountPath|nfs:|readOnly"
# expect the NFS volume at /data and gcs-$SERVICE-music at /music, read-only
```

Lancez un scan de la bibliothèque depuis l'interface web de Navidrome (ou attendez son prochain scan planifié) pour que l'album
apparaisse dans la bibliothèque. Le streaming musical ne faisait **pas** partie du run de référence — aucune bibliothèque
n'y était montée —, cette étape n'est donc pas testée sur ce module.

**Écrire-redémarrer-lire.** Modifiez un élément qui réside uniquement dans la base de données — votre mot de passe `admin`
de la tâche 2 (si ce n'est pas déjà fait) et une nouvelle playlist — puis forcez une nouvelle révision :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Connectez-vous avec le mot de passe **que vous avez défini**, et non celui généré, puis ouvrez la playlist. Si la
base de données avait été perdue, Navidrome aurait recréé `admin` à partir du secret, de sorte que seul le
mot de passe généré fonctionnerait — c'est l'élément discriminant. Le run de référence a validé l'aspect stockage : la révision fixe n'a monté que
NFS sur `/data` et n'a enregistré aucun `OutOfOrderError`. Le montage supplémentaire et la dérivation du
nom du bucket relèvent du code du socle vérifié sur Odoo_CloudRun. (L'étape **Update** suivante supprime
à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-music" --format="value(default_kms_key)"`.
- Une bibliothèque que vous stockez déjà dans un autre bucket peut être montée à la place : définissez `bucket_name` sur le nom de ce
  bucket et accordez au compte de service un accès en lecture à celui-ci.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez pas `enable_nfs`**, et ne déplacez pas `nfs_mount_path` hors de `/data`. Désactivée,
  la base de données migre vers GCS Fuse ; déplacé, le partage se monte à un emplacement sur lequel Navidrome n'écrit jamais et la
  base de données reste sur le disque temporaire du conteneur, perdue à chaque nouvelle révision.
- N'ajoutez pas d'entrée `gcs_volumes` sur `/data` ou en dessous.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket ainsi que son contenu (`force_destroy`
  vaut true par défaut) — conservez votre unique copie d'une collection musicale ailleurs.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-music` ainsi que la musique qu'il contient.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** confirmer depuis le service en cours d'exécution que Navidrome utilise sa propre base de données SQLite, et non
> Cloud SQL, et observer le plan refuser la rotation du mot de passe.

**Vous allez :** lire les variables de base de données et les volumes de la révision · soumettre une rotation de mot de passe et
lire l'erreur du plan.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Navidrome n'a pas de base de données SQL ; database_type est défini sur NONE par Navidrome_Common. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Navidrome n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière possible. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie la rotation automatisée du mot de passe de la base de données. Non applicable — Navidrome n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — Navidrome n'a pas de base de données SQL. (ex. : 90) |

Aucun de ces éléments n'est actif sur ce module. Le moteur est figé à `NONE` par la configuration partagée,
que lit le socle ; `database_type` sur le formulaire n'alimente que les gardes au moment du plan du socle,
et le module définit également `enable_cloudsql_volume = false` en dur. La base de données de Navidrome est le fichier SQLite
`navidrome.db` sous `ND_DATAFOLDER = /data`, sur le partage NFS.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation = true   # will be refused at plan
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le plan échoue avec `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0]['env'] if e['name'].startswith(('DB_','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
```

Attendu : aucun socket Cloud SQL parmi les volumes, seul le volume NFS (et ceux ajoutés lors du lab 11),
et toutes les valeurs `DB_*` vides ou absentes. Le chemin `database_type = "NONE"` et ses gardes sont
vérifiés sur App_CloudRun.

#### Points de vigilance {#watch-out-for-10}

- `database_password_length` et les paramètres de rotation n'ont aucun effet ici ; les modifier
  ne présente ni inconvénient ni avantage. Le mot de passe administrateur de Navidrome se modifie dans Navidrome.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs Cloud Run ponctuels et périodiques à côté de Navidrome, y compris
> un job qui lit le répertoire de données de Navidrome sur le partage NFS.

**Vous allez :** ajouter une paire de jobs d'initialisation enchaînés · ajouter un job nocturne qui rapporte la taille du
répertoire de données de Navidrome sur le partage · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés pendant le déploiement. Navidrome ne requiert aucun job d'init par défaut ; ne fournissez des jobs que pour des tâches personnalisées de chargement de données ou de migration. |
| `cron_jobs` | `[]` | Oui | Tâches récurrentes planifiées déployées en tant que jobs Cloud Run. (par exemple, pour des instantanés de collections ou des tâches de maintenance). |

Ce module ne fournit **aucun** job d'initialisation propre, il n'y a donc rien à reformuler :
tout ce que vous listez constitue l'ensemble complet. Un job avec `mount_nfs = true` monte le partage au même
`nfs_mount_path` que celui utilisé par le service, `/data`.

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
  name = "data-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /data; ls -la /data"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-data-size` ainsi que le déclencheur
Scheduler, et exécute la chaîne d'init dans l'ordre. Environ 5 minutes.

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
  --limit=20 --format="value(textPayload)"
```

Attendu : les deux jobs d'init ont réussi, `lab-second` s'achevant après `lab-first` ; le planificateur est
`ENABLED` avec votre cron ; l'exécution manuelle affiche la taille de `/data` et un listing qui inclut
`navidrome.db`. Le chaînage des jobs, la planification cron et les montages NFS dans les jobs sont
vérifiés sur Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-8}

- Transformez le job cron en sauvegarde : ajoutez un montage GCS en écriture (`mount_gcs_volumes = ["exports"]`)
  — un bucket qui vous appartient depuis `storage_buckets`, disons `exports` — et modifiez la commande en
  `tar czf /mnt/exports/navidrome-$(date +%F).tgz -C /data .`. Restaurez l'archive avec
  `gcloud storage ls "gs://gcs-$SERVICE-exports/"`.
- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.

#### Points de vigilance {#watch-out-for-11}

- Maintenez les jobs en **lecture seule** (read-only) par rapport à `/data`. Le service en cours d'exécution est le seul
  écrivain de la base de données ; un job qui y écrit entre en concurrence avec lui.
- Les jobs d'init exécutent des conteneurs simples avec votre commande ; ils n'exécutent pas Navidrome.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Navidrome, obtenir un test de disponibilité qui vous envoie des alertes, et ajouter votre propre
> alerte sur les métriques.

**Vous allez :** inspecter et ajuster les sondes actives · créer un test de disponibilité sur `/ping` · ajouter une
alerte sur le volume de requêtes.
**Temps :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (la valeur par défaut ici) pour le test de disponibilité, et
`support_users` (lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Cloud Run. Navidrome expose l'URL publique et non authentifiée GET /ping (renvoie &#123;"status":"ok"}) une fois le serveur HTTP démarré. Exemple : &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) Cloud Run. Utilise l'endpoint public et non authentifié GET /ping (renvoie &#123;"status":"ok"}). Exemple : &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Autre configuration de sonde de vivacité. Utilise l'endpoint public GET /ping. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Navidrome. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4 default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/ping", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/ping"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`startup_probe` et `liveness_probe` sont les variables propres de ce module et constituent les valeurs actives : la
configuration partagée les transmet au socle, qui élabore les sondes de la révision à partir de celles-ci.
`startup_probe_config` et `health_check_config` (également dans ce groupe) ne sont **pas lues** par le chemin du socle de ce
wrapper — les modifier ne change rien. Conservez les sondes sur `/ping` : elle est publique
et non authentifiée, alors que l'interface web de Navidrome sur `/` répond par une redirection vers le
lecteur plutôt qu'par un simple 200.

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

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/ping` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le lab 10
est appliqué) ; une règle d'alerte `$SERVICE-request-volume`. Dans la console, **Monitoring → Uptime checks**
montre que le test réussit depuis plusieurs régions en quelques minutes. Le câblage des sondes, du test de disponibilité et des alertes
est vérifié sur App_CloudRun ; le fait que `/ping` réponde 200 sur cette image provient de l'exécution de référence.

#### Pour aller plus loin {#explore-further-9}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` ou `health_check_config` et constatez qu'aucun changement n'a lieu sur la révision —
  ce qui confirme quels champs sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- La sonde de démarrage (startup) autorise environ 115 secondes (15 s de délai plus 10 échecs à 10 s). Un partage NFS
  long à monter se manifeste ici en premier par `STARTUP HTTP probe failed 10 times
  consecutively` — lisez le journal des révisions avant de l'élargir. Une base de données sur le mauvais système de fichiers
  ne le fait **pas** : sur GCS Fuse, le service de référence continuait à passer `/ping` alors que ses écritures échouaient,
  vérifiez donc plutôt la présence de `OutOfOrderError` (tâche 2) au lieu de vous fier à la sonde.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/ping" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/ping"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---


---

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

**Mise à jour (Update)** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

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

#### Pour aller plus loin {#explore-further-10}

- Lisez le secret créé par le lab 6 (`gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'apparaît que si la journalisation d'audit est activée.
- Vérifié sur App_CloudRun (relecture de la configuration d'audit et signalement de VPC-SC comme ignoré dans un projet sans organisation).

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-13}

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

5. **Effectuez une sauvegarde avant les modifications risquées** en archivant `/data` depuis le partage NFS (Lab 13, *Explorer plus*). Il n'y a pas de base de données Cloud SQL pour cette application ; la sauvegarde planifiée est le job de sauvegarde de fichiers `$SERVICE-files-export` (Lab 7).

6. **Attention aux quotas régionaux.** Un service always-on retient le quota de processeur Cloud Run 24 h/24 et 7 j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** (Lab 4) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro réplica tout en continuant de consommer `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Trace de stockage** — Les lignes `OutOfOrderError` indiquent que la base de données se trouve sur GCS Fuse (Tâche 2, étape 4) ; une connexion qui ne fonctionne qu'avec le mot de passe généré signifie que la base de données a été recréée (Lab 11).

4. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou 404 du trafic entrant (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **La révision ne devient jamais prête, `STARTUP HTTP probe failed` :** vérifiez que le volume NFS est monté sur `/data` (Tâche 2, étape 3) et que la machine virtuelle NFS est `RUNNING` (Lab 9).
- **`OutOfOrderError` sur `navidrome.db-shm` ou `navidrome.db-journal` alors que le service semble sain :** la base de données se trouve sur GCS Fuse — `enable_nfs` a été désactivé, ou une entrée `gcs_volumes` a été placée à `/data` (Lab 11). C'est l'anomalie exacte que le run de référence a détectée et corrigée.
- **Votre propre mot de passe cesse de fonctionner et seul le mot de passe généré permet de se connecter ; les playlists ont disparu :** la base de données a été recréée sur un répertoire vide — `nfs_mount_path`, `nfs_instance_name` ou `application_name` a changé. Les anciennes données se trouvent toujours sur l'ancien chemin ou l'ancien serveur.
- **La bibliothèque est vide :** rien n'est monté sur `/music` par défaut. Ajoutez-y une entrée `gcs_volumes` (Lab 11) et lancez une analyse.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
  Hormis le job de sauvegarde `files-export` du socle (lab 7), le module ne fournit aucun job propre ; par conséquent, tout autre job répertorié est un job que vous avez ajouté (lab 13).
- **Le test de disponibilité (uptime check) échoue sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/ping` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro par mise à l'échelle.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur l'IAP, la barrière (fence), l'accès public sans le mot de passe généré, le SQL personnalisé ou la rotation des mots de passe :** lisez le message — ces protections se déclenchent avant toute modification (Labs 2, 5, 9, 12).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, les buckets GCS (y compris le bucket `music` que vous avez ajouté dans le Lab 11, et la musique qu'il contient), le secret du mot de passe administrateur, tous les jobs Cloud Run que vous avez ajoutés, ainsi que les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le serveur NFS partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Navidrome pour les Tâches 3 à 6 {#navidrome-specific-notes-for-tasks-36}

- **Mise à niveau de Navidrome.** Définissez `application_version` sur un tag de version exact tel que `0.54.5` (pas de préfixe `v` ; Lab 3) ; l'image est reconstruite et la nouvelle révision ouvre la même base de données sur le partage, que Navidrome migre au démarrage. Archivez d'abord `/data` (Lab 13) — une migration de schéma ne peut pas être annulée par un retour arrière (rollback) de la révision.
- **Mot de passe administrateur.** Le secret contient le mot de passe avec lequel `admin` a été créé lors du premier démarrage. Modifiez-le dans Navidrome ; le secret n'est pas mis à jour et n'est plus utilisé tant qu'il y a des utilisateurs.
- **Avant de supprimer,** archivez `/data` si vous souhaitez conserver la base de données (Lab 13). Le fait que le répertoire de données sur le serveur NFS partagé soit supprimé ou non avec le déploiement est décidé par le nettoyage (teardown) du socle, et non par ce module ; vérifiez le partage par la suite à l'aide d'un job ponctuel qui liste l'export NFS plutôt que de faire des suppositions.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | Décrit l'objectif du module. (par exemple, "Navidrome Cloud Run: Deploy the Navidrome music server on Google Cloud Run.") |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement (par ex. 50). |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un sidecar Cloud SQL Auth Proxy. Navidrome n'utilise pas Cloud SQL — cette valeur doit rester fausse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | **Non lu par ce wrapper.** La description du service provient de `description` (Lab 3). |
| `backup_file` | `"backup.sql"` | **No** | Un **nom de fichier** brut que le socle importerait ; transmis par `main.tf`. Pour cette application, un import restaure une archive du job de sauvegarde de fichiers dans un nouveau site (Lab 7). |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` (requis alors — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Yes | **Non lu par ce wrapper.** La configuration partagée fixe la source de l'image à `custom` : Cloud Build compile le Dockerfile en une ligne du module `FROM deluan/navidrome`. |
| `container_resources` | voir `variables.tf` | Oui | **Non lu par ce wrapper.** Les limites du conteneur proviennent de `cpu_limit` et `memory_limit` (Lab 4). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | `false` | Yes | **Inerte ici.** `main.tf` transmet `enable_redis = false` au socle quelle que soit la valeur définie ici ; Navidrome n'utilise pas Redis. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Oui | Hôte Redis explicite (par ex. une IP Memorystore). Memorystore n'est jamais découvert automatiquement. |
| `redis_port` | `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Navidrome avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime & Scaling | Dimensionner le processeur et la mémoire pour les analyses de bibliothèque, comprendre pourquoi le module conserve un réplica, et choisir entre une instance chaude et la mise à l'échelle à zéro (scale-to-zero) |
| Lab 5 — Ingress, VPC & IAP | Contrôler qui peut accéder à l'URL `run.app`, voir le plan refuser une URL publique sans le mot de passe généré, et placer l'authentification Google en amont de Navidrome |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Backup & Maintenance | Voir ce que la sauvegarde planifiée archive pour une application sans Cloud SQL, ce que fait un import de sauvegarde ici, et où résident les données réelles de Navidrome |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Observez le plan refuser le SQL personnalisé et épinglez ou découvrez le serveur NFS qui héberge les données de Navidrome |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placez Navidrome derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Montez une bibliothèque musicale sur `/music` depuis un bucket et prouvez que la base de données sur le partage NFS survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Confirmez que Navidrome utilise sa propre base de données SQLite plutôt que Cloud SQL, et observez le plan refuser la rotation du mot de passe |
| Lab 13 — Jobs et tâches planifiées | Ajoutez vos propres jobs d'initialisation et un job planifié qui rapporte la taille des données de Navidrome sur le partage NFS |
| Lab 14 — Observabilité et santé | Ajustez les sondes `/ping`, créez un test de disponibilité et une règle d'alerte personnalisée |
| Lab 23 — VPC Service Controls et journaux d'audit | Activer la journalisation détaillée des audits et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé |
