---
title: "Audiobookshelf sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Audiobookshelf sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Audiobookshelf_CloudRun.md @ ce7fdd13 sha256:53c369e3bbc5 -->

# Audiobookshelf sur Cloud Run — Guide de lab {#audiobookshelf-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Audiobookshelf_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 25 à 35 minutes, dont la majeure partie passée à attendre le build de l'image et le premier déploiement ; chaque lab de fonctionnalité 5 à 30 minutes ; l'ensemble des labs de bout en bout environ 5 à 6 heures.

Audiobookshelf est un serveur open-source auto-hébergé pour les livres audio et les podcasts, doté d'un lecteur web et d'applications mobiles qui synchronisent la progression de l'écoute. Le module **Audiobookshelf sur Cloud Run** crée une image wrapper d'une seule ligne avec Cloud Build
(`FROM ghcr.io/advplyr/audiobookshelf:<tag>`, le tag étant tiré de `application_version` ; la
valeur par défaut `latest` résout vers le tag épinglé `2.39.0`) et l'exécute en tant que service Cloud Run v2 (gen2,
1 vCPU / 1 Gio, processeur basé sur les requêtes) à l'écoute sur le port **80**, avec exactement une instance
(`min_instance_count = max_instance_count = 1`). Il n'y a **pas de base de données Cloud SQL**
(`database_type = "NONE"`) : Audiobookshelf conserve ses utilisateurs, ses bibliothèques et la progression de l'écoute dans une
base de données SQLite, et le module redirige ses deux chemins de données vers le compartiment
`gcs-$SERVICE-storage`, monté sur `/data` avec **GCS Fuse** (`CONFIG_PATH=/data/config`,
`METADATA_PATH=/data/metadata`). Il s'agit d'un wrapper léger : les éléments spécifiques à Audiobookshelf (le
Dockerfile wrapper, le compartiment de stockage et son point de montage, ainsi que ces deux variables d'environnement) proviennent de la configuration de l'application Audiobookshelf partagée, et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_CloudRun. Le module crée un secret propre : le mot de passe généré du premier administrateur, `admin`.

> **SQLite sur GCS Fuse.** Le stockage réseau ne peut pas fournir le verrouillage de fichiers sur lequel SQLite s'appuie, donc
> ce module conserve exactement une instance (`max_instance_count = 1`) pour exclure les écritures
> concurrentes. Un test écriture → nouvelle révision → relecture a réussi sur cette disposition (voir *Ce qui a été testé*),
> mais Audiobookshelf écrit la progression de l'écoute en continu, et la lecture prolongée n'a jamais
> été mise à l'épreuve. Considérez la variante Cloud Run comme adaptée à un usage léger ; la variante GKE place
> `/data` sur un disque persistant.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non
les fonctionnalités de bibliothèque d'Audiobookshelf. C'est de nombreux labs en un : tout le monde déploie et vérifie une
base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris
  se connecter en tant qu'administrateur (l'utilisateur root). Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière. Deux groupes (SQL personnalisé, base de données) n'ont
  rien à traiter car il n'y a pas de base de données ; leurs labs expliquent pourquoi et montrent les protections.
  Le groupe de sauvegarde copie le compartiment d'Audiobookshelf au lieu d'une base de données.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements précédents de ce
catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code
  de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Audiobookshelf avec les valeurs par défaut, se connecter en tant qu'administrateur et trouver chaque ressource créée | 25–35 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Audiobookshelf sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'app, épingler `application_version` et retracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, comprendre pourquoi Audiobookshelf s'exécute avec exactement une instance et libeller le service | 20–30 min | Faible (l'instance est déjà toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut atteindre l'URL `run.app` et placer la connexion Google devant Audiobookshelf | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer une variable nommée d'après un identifiant être déplacée automatiquement dans Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, et comment copier les données d'Audiobookshelf hors de son compartiment | 10 min | Non | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour CI/CD : dépôt GitHub + token ou installation d'App |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Audiobookshelf, qui ne possède pas de base de données SQL | 5 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Audiobookshelf, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Relire le montage `/data`, ajouter un compartiment de médias monté à côté en tant que bibliothèque de livres audio, et prouver que les données survivent à une nouvelle révision | 30 min | Faible (stockage multimédia) | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration "sans base de données" d'Audiobookshelf et les protections au moment du plan qui la maintiennent cohérente | 10 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui signale la taille du point de montage des données | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes `/healthcheck` d'Audiobookshelf, voir quels champs de sonde sont actifs, et ajouter un test de disponibilité et une alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée, et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Audiobookshelf depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource qu'il provisionne.
- Expliquer où Audiobookshelf conserve ses données sur Cloud Run, où vos fichiers de livres audio peuvent résider, et ce que protège le paramètre d'instance unique.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le compartiment, le secret ou la politique déployé.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, l'Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des labs de fonctionnalités — sont modifiés par la suite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les paramètres indiqués par le lab, puis soumettez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Update-safe vs not.** Les champs signalés comme sécurisés pour les mises à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **One lab at a time.** Appliquez, vérifiez, puis effectuez un **Revert** avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire ; pensez donc à répéter vos entrées précédentes ainsi que les valeurs par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Verify by reading the deployed object back.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape *Verify* lit le service, le job, le bucket, le secret ou la règle en direct, ou teste l'point de terminaison. Les tests de groupe sur ce module ont révélé que plusieurs paramètres s'étaient appliqués correctement sans rien faire ; la relecture est le seul signal fiable.
- **Group 0 variables are never shown on the form** — elles sont définies par la plateforme ou par un module encapsuleur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Audiobookshelf (Cloud Run)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Configurez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme crée le bucket de stockage, compile l'image d'encapsulation avec Cloud Build
   (`FROM ghcr.io/advplyr/audiobookshelf:2.39.0` pour le paramètre par défaut `latest`), et démarre le
   service avec le bucket monté sur `/data`. Il n'y a pas de base de données ni de
   job d'initialisation ; le seul secret est le mot de passe de l'administrateur. Les premiers déploiements prennent environ **10 à 20 minutes**, la majeure partie de ce temps étant consacrée à la compilation de l'image.

3. Une fois l'opération terminée, recherchez les ressources à l'aide de filtres indépendants du nom, afin que les commandes continuent
   à fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~audiobookshelf" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

La ligne de base avec les valeurs par défaut : 1 vCPU / 1 Gio, processeur basé sur les requêtes, exactement une instance, gen2,
accès public entrant, pas de base de données (`database_type = "NONE"`, `enable_cloudsql_volume = false`), pas de NFS,
pas de Redis, et deux buckets : `gcs-$SERVICE-storage` (ajouté par la configuration d'Audiobookshelf et
monté sur `/data`) et `gcs-$SERVICE-backups` (toujours créé par le socle).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) — la limite est fixée par la contrainte de GCP sur la longueur des ID de compte de service (30 caractères max). |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez qu'Audiobookshelf répond. Les sondes de démarrage et de vivacité appellent toutes deux `/healthcheck` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"
   ```

   Attendu : `200`. *La ligne de base du 2026-08-15 a validé les tests avec la
   configuration par défaut.*

2. Vérifiez les éléments transmis à Audiobookshelf par la configuration de démarrage :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'] in ('CONFIG_PATH','METADATA_PATH','PORT','DB_HOST')}); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])])"
   ```

   Attendu : `CONFIG_PATH = /data/config`, `METADATA_PATH = /data/metadata`, un champ `DB_HOST` vide
   (il n'y a pas de base de données Cloud SQL), pas de `PORT` (Cloud Run le définit lui-même à partir de `container_port`),
   et un volume monté sur `/data`.

3. Ouvrez `$SERVICE_URL` dans un navigateur. Le module a déjà créé l'administrateur (l'utilisateur racine)
   `admin`, afin qu'aucun autre utilisateur ne puisse s'approprier le serveur. Lisez son mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`), connectez-vous et modifiez-le dans l'interface Web :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~audiobookshelf AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Les labs suivants désignent ce compte sous le nom d'utilisateur racine. Le lab 5 restreint les utilisateurs autorisés à accéder à l'URL.

4. Examinez les données présentes dans le bucket — il s'agit de l'état du serveur :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/" | head -20
   ```

   Attendu : `config/absdatabase.sqlite` (ainsi que ses migrations) et une arborescence `metadata/`. *Il s'agit des
   chemins qu'un test précédent a trouvés dans le bucket le 2026-09-10.*

Résumé des ressources provisionnées par la ligne de base :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export
gcloud secrets list --project="$PROJECT" --filter="name~audiobookshelf" --format="value(name.basename())"   # …-admin-password
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Attendu : un job (`$SERVICE-files-export`, la sauvegarde des fichiers du lab 7), un secret (le mot de passe de l'administrateur) et les deux buckets listés ci-dessus. Audiobookshelf ne contient aucun livre audio
pour l'instant : le lab 11 ajoute un bucket pour les stocker et le monte en tant que dossier de bibliothèque.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Audiobookshelf avec son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la barrière IAM-deny optionnelle et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite
`roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être
attribué qu'au niveau de l'**organisation** (ou du dossier) ; un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (par ex., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des accès à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd ses accès à l'échelle du projet sur ceux-ci. Nécessite dedicated_service_account_id. Le déployeur doit disposer des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes pouvant toujours accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : celui qui la déploie et les administrateurs de secours (break-glass). (par ex., ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "media" } # lowercase keys/values
dedicated_service_account_id = "audiobookshelf-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification
et à trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes et à une **nouvelle révision** (le
compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: audiobookshelf-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~audiobookshelf-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Audiobookshelf still works under the new identity (data bucket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le
  compte partagé dispose d'un accès à l'échelle du projet aux secrets de chaque application du tenant ; le compte dédié
  est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la politique IAM du bucket de stockage pour voir l'attribution par bucket :
  `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-storage"`. (Le seul secret
  propre à Audiobookshelf est le mot de passe de l'administrateur.)
- **Barrière (parcours en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`,
  le plan sonde d'abord les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est
  manquant, **l'exécution échoue au moment de la planification** avec un message indiquant le nom de la permission manquante, avant
  qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux
  ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de
  `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération
  pendant une période calme. Vider ce champ ramène Audiobookshelf sur le compte partagé. La nouvelle
  identité doit également pouvoir accéder à `gcs-$SERVICE-storage` pour `/data` ; le module socle lui accorde l'accès
  aux propres buckets de l'application.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; ce n'est pas le cas du
  compte partagé du tenant.
- `support_users` sont de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié
est supprimé par l'apply.

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la barrière n'y a pas non plus été testée (nécessite des rôles d'organisation) ; non réexécuté sur Audiobookshelf.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et le versionnage de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"audiobookshelf"` | **Non** | Identifiant interne pour le service Audiobookshelf. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre, de 1 à 20 caractères alphanumériques minuscules ou tirets. (par ex., 'audiobookshelf', 'audiobookshelf-prod') |
| `application_display_name` | `"Audiobookshelf Media Server"` | Oui | Nom lisible par l'homme affiché dans l'UI de la plateforme et dans la console Cloud Run. (par ex., 'Audiobookshelf Audiobook Server') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement. (par ex., 'Serveur Audiobookshelf pour les livres audio et les podcasts') |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker Audiobookshelf. 'latest' compile la version épinglée 2.39.0 ; ou épinglez une version spécifique. (par ex., 'latest', '2.39.0') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Audiobookshelf (lab)"              # free text
description              = "Audiobookshelf lab deployment"     # becomes the Cloud Run service description
application_version      = "<an exact ghcr.io/advplyr/audiobookshelf tag>"   # default "latest" builds 2.39.0
```

**Ce que font les champs Audiobookshelf de ce groupe :**

- `application_display_name` est le nom affiché sur la plateforme et sur le tableau de bord de surveillance.
- `description` est transmis à la configuration de l'application Audiobookshelf, et le module socle l'utilise
  comme description du service Cloud Run.
- `application_version` est le tag `ghcr.io/advplyr/audiobookshelf` avec lequel l'image du wrapper est construite
  `FROM`. Il est passé comme argument de build `AUDIOBOOKSHELF_VERSION` (et non `APP_VERSION`, que
  le module socle définit lui-même). La valeur `latest` est convertie vers la version épinglée `2.39.0`, de sorte que le
  build par défaut est reproductible ; toute autre valeur est utilisée telle quelle comme tag (les tags
  d'Audiobookshelf sont des versions simples telles que `2.39.0`).

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. Un changement de version lance un build **Cloud Build** de l'image du wrapper
(quelques minutes) et crée une nouvelle révision ; la description met à jour le service sur place. La
base de données SQLite et les métadonnées se trouvent dans le bucket `/data`, et non dans le conteneur, de sorte qu'une nouvelle révision
les conserve.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# Audiobookshelf lab deployment   …/audiobookshelf:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Ouvrez ensuite l'URL et connectez-vous en tant qu'utilisateur root de la tâche 2 : cela fonctionne toujours sur la nouvelle révision,
car `config/absdatabase.sqlite` se trouve dans le bucket. *Montée de version, build et nouvelle révision
vérifiés sur `App_CloudRun` ; la persistance de l'utilisateur root
après une nouvelle révision a été observée sur Audiobookshelf lors d'un test précédent
(10/09/2026).*

#### Pour aller plus loin {#explore-further-1}

- Comparez l'empreinte (digest) de l'image avant et après : le wrapper n'ajoute rien à l'image amont, de sorte que
  le build consiste en un ré-étiquetage dans Artifact Registry suivi d'une nouvelle révision.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans chaque nom de ressource ; un changement crée un service, des buckets et des secrets flambant neufs, et laisse orphelins ou détruit les anciens — y compris `gcs-$SERVICE-storage`, qui héberge la base de données du serveur.
- `application_name` plus `tenant_id` doivent respecter la limite de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Un tag qui n'existe pas fait échouer l'étape Cloud Build ; le service conserve sa révision précédente.
- Audiobookshelf met à jour sa base de données au démarrage (le bucket contient un
  répertoire `migrations`). Revenir à une version `application_version` plus ancienne après une mise à niveau n'a pas été testé ; faites une copie
  du bucket avant de changer de version (Lab 7).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Audiobookshelf Media Server"
description              = "Audiobookshelf — self-hosted audiobook and podcast server"
application_version      = "latest"
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le conteneur d'Audiobookshelf, comprendre pourquoi il exécute exactement une instance chaude
> et voir quels changements de runtime placeraient deux instances d'écriture sur ses fichiers SQLite.

**Ce que vous ferez :** augmenter le processeur/la mémoire et le délai d'attente des requêtes · étiqueter et annoter le service · découvrir pourquoi
`max_instance_count`, `traffic_split` et la mise à l'échelle à zéro (scale-to-zero) sont laissés intacts dans ce module.
**Temps :** 20 à 30 min · **Coût :** faible — la base conserve déjà une instance chaude
(`min_instance_count = 1`) ; l'augmentation du processeur/de la mémoire accroît son coût · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Audiobookshelf. |
| `cpu_limit` | `"1000m"` | Oui | Limite de processeur allouée à chaque instance de conteneur. (ex. : '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Dimensionnez cette valeur en fonction de votre bibliothèque de livres audio/podcasts. (ex. : '1Gi', '4Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en vie. Définissez sur 1 ou plus pour garder l'instance chaude et éviter les démarrages à froid (cold starts). (ex. : 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de files d'attente, jobs planifiés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Pour une instance unique d'Audiobookshelf, maintenez cette valeur à 1 pour la cohérence des données. (ex. : 1) Au maximum un conteneur s'exécute, même avec une valeur plus élevée. |
| `container_port` | `80` | Oui | Port TCP sur lequel le conteneur Audiobookshelf écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. Par défaut à 80 (port HTTP par défaut d'Audiobookshelf). (ex. : 80) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant de renvoyer un délai d'attente 504. Plage valide : 0 à 3600. (ex. : 300) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. (ex. &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource de service Cloud Run. (ex. &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur Audiobookshelf dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole standard HTTP/1.1 (par défaut pour Audiobookshelf), ou 'h2c' pour HTTP/2 en clair. (ex. : 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage de la socket Cloud SQL Auth Proxy. Non applicable — Audiobookshelf n'a pas de base de données Cloud SQL. |

**Pourquoi les valeurs par défaut sont ainsi conçues.** Audiobookshelf est un processus Node unique ; 1 vCPU / 1 Go
est la valeur par défaut du module (sa description de la mémoire indique de la dimensionner selon votre bibliothèque). `min_instance_count = 1` évite un démarrage à froid lorsque vous ouvrez l'application.
`max_instance_count = 1` est le paramètre important : la base de données du serveur est un fichier SQLite situé sur le montage
GCS Fuse à `/data`, et GCS Fuse ne peut pas fournir les verrous de SQLite. Une seconde instance constituerait donc un
deuxième rédacteur non coordonné sur le même fichier. Le module n'expose pas
`cpu_always_allocated`, de sorte que la valeur par défaut du socle s'applique : le processeur n'est alloué que lorsqu'une requête
est en cours de traitement. Audiobookshelf exécute également des tâches d'arrière-plan (analyses de bibliothèque, vérification
d'épisodes de podcasts) ; avec un processeur basé sur les requêtes, ce travail est ralenti entre les requêtes. L'impact réel
de ce comportement n'a pas été mesuré.

#### Étape 1 — Configurer {#step-1--configure-2}

Modifiez uniquement les paramètres qui n'ajoutent pas de rédacteur :

```hcl
cpu_limit           = "2000m"
memory_limit        = "2Gi"
timeout_seconds     = 900                    # long uploads
service_labels      = { tier = "media" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Une nouvelle révision est créée (les ressources, étiquettes et annotations font partie du
modèle). Les données du seing (bucket) ne sont pas touchées. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'true'` (processeur basé sur les requêtes), `execution-environment: gen2`,
`timeoutSeconds: 900`, ainsi que votre étiquette et votre annotation. *Vérifié le `App_CloudRun` ; non réexécuté sur Audiobookshelf.*

#### Pour aller plus loin {#explore-further-2}

- **Lisez, sans les modifier, les paramètres influençant le nombre de rédacteurs.** `traffic_split` distribuerait une partie du
   trafic à partir d'une révision plus ancienne — soit une deuxième instance en cours d'exécution sur les mêmes fichiers `/data`.
  `max_instance_count = 2` permet à Cloud Run d'en ajouter une sous charge. Ces deux options violent l'hypothèse d'un rédacteur
  unique sur laquelle repose le module ; aucune n'a été testée ici.
- `min_instance_count = 0` passe à l'échelle à zéro après environ 15 minutes d'inactivité. Les données restent dans le
  bucket, rien n'est donc perdu, mais la visite suivante subit un démarrage à froid, et le test de disponibilité (uptime check) du Lab 14 n'est
  alors pas créé. *Code uniquement.*
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester `80` : Audiobookshelf écoute sur le port `PORT` injecté par Cloud Run,
  et les deux sondes appellent ce port. N'ajoutez pas de variable d'environnement `PORT` (Lab 6).
- `execution_environment = "gen1"` n'est pas pris en charge pour les volumes GCS Fuse ; conservez `gen2`.
- `cloudsql_volume_mount_path` et `container_protocol` n'ont aucun effet ici (pas de base de données ;
  Audiobookshelf utilise HTTP/1.1).
- Cloud Run superpose les révisions lors d'un déploiement : pendant un court instant, l'ancienne et la nouvelle révision peuvent
  tourner simultanément sur `/data`. Cette fenêtre est inhérente à chaque mise à jour et faisait partie du
  test du round 78 qui a réussi ; évitez les analyses et les téléchargements pendant qu'une mise à jour se déploie.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
timeout_seconds     = 300
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` d'Audiobookshelf et exiger une
> authentification Google avant quiconque n'accède à Audiobookshelf.

**Ce que vous ferez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou
appliquer) IAP et voir les garde-fous au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration
externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé via
la console Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux
projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Détermine quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'internal' pour un accès VPC uniquement, 'all' pour un accès Internet public (nécessaire pour accéder directement à l'interface Web), ou 'internal-and-cloud-load-balancing' en présence d'un équilibreur de charge (Load Balancer). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Détermine quel trafic sortant est acheminé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918, ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. (ex. : ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (sans configuration externe) :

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

Définissez ensuite de nouveau `ingress_settings = "all"` et confirmez que `/healthcheck` renvoie 200. *Vérifié le `App_CloudRun` ; non réexécuté sur Audiobookshelf.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une URL `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"` non authentifiée
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion d'Audiobookshelf.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et l'absence de `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant toute modification. C'est intentionnel : activer IAP
  supprime l'accès public lors de la même application, de sorte qu'un échec ultérieur laisserait Audiobookshelf
  accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants d'Audiobookshelf (flux de podcasts,
  recherches de métadonnées) via Cloud NAT. Vérifiez que le service répond toujours avec un code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission d'invoker manquante ; la propre réponse d'Audiobookshelf =
  mauvais chemin.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le composant `enable_cdn` du Lab 10.
- IAP ajoute une authentification en amont d'Audiobookshelf ; Audiobookshelf demande tout de même sa propre connexion
  derrière. Les applications mobiles Audiobookshelf ne peuvent pas finaliser une authentification IAP et cessent donc de fonctionner
  tant qu'IAP est activé. *Non testé ici.*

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

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre correctement la configuration et les identifiants au conteneur, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair au nom d'identifiant en secret · ajouter une annotation de service personnalisée et des libellés de service.
**Temps :** 20 à 30 min · **Coût :** nul · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run (par ex. &#123; TOKEN_SECRET = "..." }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet d'attendre la fin de la réplication globale de Secret Manager. Plage valide : 0 à 300 (par ex., 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager (par ex., '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service va référencer (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les stratégies d'organisation restreignant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure —, pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non réexécuté sur Audiobookshelf.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'erreur : les secrets référencés doivent exister avant le déploiement.
- Remplacez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'affecte pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification ; rien n'est soumis à rotation (Audiobookshelf ne possède pas de mot de passe de base de données à faire pivoter — Lab 12).
- **Ne surchargez pas les variables propres d'Audiobookshelf** ici, sauf intention explicite : `CONFIG_PATH` (`/data/config`, la base de données SQLite) et `METADATA_PATH` (`/data/metadata`, les couvertures, le cache et les sauvegardes) pointent Audiobookshelf vers le montage `/data`. Toute entrée portant l'un ou l'autre de ces noms dans `environment_variables` l'emporte sur la valeur du module — hors du compartiment si le chemin se trouve en dehors de `/data`.
- **Ne définissez jamais `PORT`.** Cloud Run la définit à partir de `container_port` et rejette toute révision qui la déclare (une version précédente de ce module le faisait, et chaque premier déploiement échouait).

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis lancez apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** découvrir ce que la sauvegarde planifiée du socle copie sur un module dépourvu de base de données, ainsi que la méthode pour copier vous-même les données d'Audiobookshelf.

**Vous allez :** localiser le job de sauvegarde de fichiers et sa planification · voir ce que `backup_retention_days`
fait ici · comprendre le rôle d'un import ici · copier le compartiment `/data`.
**Temps :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver (par ex., '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le compartiment GCS de sauvegarde (par ex., 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de sauvegarde unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive (par ex., 'gcs'). |
| `backup_uri` | `""` | **Non** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le compartiment de sauvegarde, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde (par ex., 'tar'). |

**What applies here.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL et
ne crée donc aucun job `db-export`. Ce site disposant de son propre compartiment, il crée à la place le job
`$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à
`backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-storage` dans `files/storage/` du
compartiment de sauvegarde `gcs-$SERVICE-backups` ; un site sans dossier sur le disque partagé n'obtient aucun
archive `backups/backup-<time>.tar.gz`, uniquement cette copie. Les fichiers sont copiés tels quels ; contrairement à ce qui se passe sur
un disque partagé, les fichiers SQLite ne sont pas vérifiés. `backup_retention_days` n'a rien à supprimer sur ce
site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site ne comportant que des compartiments n'en a
aucune ; la copie active dans `files/` n'est jamais purgée. `enable_backup_import = true` n'est plus
refusée au moment du plan ; la fin de l'étape 3 indique ce qu'elle fait ici. `backup_source` et `backup_format`
ne sont lues que par un import, et `backup_uri` n'est pas transmise du tout au socle par
`Audiobookshelf_CloudRun/main.tf` (le socle lit `backup_file`).

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Seul le paramètre de rétention du job de sauvegarde est modifié ; le
service n'est pas touché. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant l'existence de la sauvegarde de fichiers,
le plan refusait cette action (*"enable_backup_import = true requires database_type to be set to a valid
database engine (not "NONE")."*). Désormais, la mise à jour crée le job `$SERVICE-files-import` et l'exécute
. Un site sans dossier sur le disque partagé n'ayant pas d'archive, `backup_file` peut rester en l'état :
le job restitue chaque compartiment depuis `files/<bucket>/` du compartiment de sauvegarde du site, et ce uniquement si
aucun des compartiments du site ne contient de fichier. Sur ce site en cours d'exécution, dont le compartiment contient des fichiers, l'opération s'arrête
avec *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has
been changed."* (ou, tant qu'aucun backup n'a encore tourné, avec *"… holds no copy of a bucket of this site,
så there is nothing to restore."*) et la mise à jour échoue. Pour restaurer, déployez un nouveau site avec
`deploy_application = false`, copiez le dossier `files/` de l'ancien compartiment de sauvegarde du site dans le nouveau
(`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis effectuez la mise à jour avec
`deploy_application = true` et `enable_backup_import = true` ; consultez la section *A site that has only buckets* dans
le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle
(`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur Audiobookshelf. La configuration "sans base de données"
est validée sur `App_CloudRun`.*

**Protecting your library data.** Tout ce qu'Audiobookshelf stocke — sa base de données SQLite
(`config/`) ainsi que ses métadonnées, ses couvertures et son cache (`metadata/`) — se trouve dans `gcs-$SERVICE-storage`. Par conséquent, une
copie de ce compartiment constitue une sauvegarde complète de l'état du serveur. (Vos fichiers audiobooks
résident là où vous les avez montés ; voir le Lab 11.) Effectuez une copie lorsque personne n'écrit :

```bash
gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://gcs-$SERVICE-backups/manual-$(date +%Y%m%d)/"
gcloud storage ls "gs://gcs-$SERVICE-backups/"
```

Audiobookshelf dispose également de sa propre fonction de sauvegarde dans ses paramètres de serveur, qui écrit dans le
répertoire de métadonnées — pour ce déploiement, dans le même compartiment. *Comportement du produit, non testé
ici.* Le Lab 13 présente un job planifié qui lit le point de montage.

#### Points de vigilance {#watch-out-for-5}

- `backup_retention_days` s'applique uniquement aux archives du job de sauvegarde dans `backups/` : une copie que vous placez vous-même dans le compartiment de sauvegarde n'est jamais supprimée par celui-ci. Copiez-la ailleurs pour une conservation à long terme.
- Le compartiment de sauvegarde et le compartiment de stockage sont tous deux supprimés lors de la suppression du déploiement
  (`force_destroy`). Téléchargez une copie avant de tout détruire.
- Une copie réalisée pendant qu'Audiobookshelf écrit peut capturer un fichier SQLite au milieu d'une mise à jour ; effectuez-la lorsque
  l'application est inactive.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire sur le service, observer ce qu'elle fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build et de promotion Cloud Deploy piloté par GitHub.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses dépendances · observer une protection au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (autorisation binaire) / 40+ min (CI/CD) · ** coût :** aucun (les environnements de Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build. (par ex., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger=false. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée du déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait passer le pipeline CI/CD à un pipeline Cloud Deploy géré par Google Cloud. Requiert enable_cicd_trigger=false. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien par défaut : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique s'applique à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (groupe 0) mais **non transmis** par
`Audiobookshelf_CloudRun/main.tf`, de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique quel que soit
votre choix ; l'autorisation binaire est enregistrée sur le service mais rien n'est bloqué.

CI/CD (externe — uniquement si vous disposez d'un dépôt et d'identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. `enable_binary_authorization` n'est pas modifiable sans redéployer : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et révision) pour chaque push sur la branche. *L'autorisation binaire est vérifiée sur `App_CloudRun` ; le pipeline GitHub relève d'une configuration externe et ne fait pas partie de cet enregistrement.*

Audiobookshelf est déjà construit à partir d'un Dockerfile (l'enveloppe sur une seule ligne dans la
configuration d'Audiobookshelf), un dépôt contenant ce Dockerfile suffit donc pour que le déclencheur le compile.

#### Pour aller plus loin {#explore-further-5}

- **Protection.** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : l'opération échoue lors du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : lorsque le déclencheur fonctionne, définissez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle compte pour l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attesteur de la politique, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service et ses propres jobs. La question de savoir si chaque étape bénéficie de son propre montage de bucket `/data` sur Audiobookshelf n'a pas été testée ; vérifiez les volumes des services d'étape avant d'y saisir des données réelles.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attesteur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire en silence.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment du plan · découvrir le rôle des deux champs NFS
renseignés dans ce groupe.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à Audiobookshelf (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Non applicable à Audiobookshelf. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans GCS. Non applicable à Audiobookshelf. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur root. Non applicable à Audiobookshelf. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est détecté ou créé par la plateforme. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Audiobookshelf n'en a pas — ses données résident dans un fichier SQLite sur le point de montage `/data`.

Les deux champs NFS de ce groupe sont associés au Lab 11 : `nfs_instance_name` cible une VM de serveur NFS spécifique au lieu d'auto-découvrir celle de Services_GCP, et `nfs_instance_base_name`
nomme une VM NFS intégrée (inline) dans un déploiement autonome. Tous deux sont transmis au socle mais ne sont
lus que lorsque `enable_nfs = true` est activé, ce qu'Audiobookshelf laisse désactivé.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` n'est lu
que par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement affiche l'échec du plan et indique que le service dessert toujours sa révision actuelle (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → 200). *La protection est assurée par la validation du socle ; « aucune base de données » est prouvé sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Audiobookshelf derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à Audiobookshelf sur un nom d'hôte automatique `nip.io` · prouver que les probes XSS et d'injection SQL sont bloqués · activer le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous gérez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (ex. : ['audiobookshelf.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définir sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. (ex. : true) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définir sur 0 pour désactiver. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours (valeur de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Audiobookshelf through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthcheck"           # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux, et les deux URL de test renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non rejoué sur Audiobookshelf.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `books.<your-domain>` pointant vers `LB_IP`, puis configurez `application_domains = ["books.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès au CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les probes peuvent renvoyer 200 d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Pointez votre navigateur et les applications mobiles Audiobookshelf vers le nom d'hôte de l'équilibreur de charge une fois que Cloud Armor est actif ; l'URL `run.app` est fermée.
- Les règles OWASP et le blocage basé sur le taux inspectent chaque requête ; les sessions d'écoute longues génèrent de nombreuses requêtes par plage d'octets. Si la lecture ou les imports commencent à renvoyer 403, consultez les journaux de requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée. *Non testé sur Audiobookshelf.*
- Le module ne définit aucune politique de cache CDN propre, les valeurs par défaut de Cloud CDN déterminent donc ce qui est mis en cache. Vérifiez les en-têtes ci-dessus avant de compter sur le CDN pour Audiobookshelf.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est actif.
- `image_retention_days`, `max_images_to_retain` et `delete_untagged_images` ne peuvent pas nettoyer l'Artifact Registry partagé que gère Services_GCP (voir le tableau).
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** relire le point de montage GCS Fuse qui héberge la base de données d'Audiobookshelf, ajouter un bucket de médias en tant que bibliothèque de livres audio sans perte de données, et prouver que les données survivent à une nouvelle révision.

**Vous allez :** lire le point de montage `/data` de la révision · ajouter un bucket de médias et le monter à côté de `/data` · effectuer une écriture, puis une nouvelle révision, puis une relecture.
**Durée :** 30 min · **Coût :** faible (stockage des médias) · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés et des clés KMS ; elles n'ont pas été testées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Le bucket de stockage Audiobookshelf est créé automatiquement. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) monté dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes du système de fichiers via GCS Fuse. Le bucket de stockage Audiobookshelf est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneur dans Artifact Registry. |

**Comment Audiobookshelf utilise ce groupe.** La configuration d'Audiobookshelf ajoute le bucket `gcs-$SERVICE-storage` (via la propre liste de buckets du module, il existe donc indépendamment de ce que vous mettez dans `storage_buckets`) et un volume GCS Fuse nommé `storage` monté sur **`/data`**. Audiobookshelf conserve sa base de données SQLite sous `/data/config`, et ses couvertures, son cache et ses sauvegardes sous `/data/metadata`. Le module ne monte **aucun dossier de médias** : vos livres audio et podcasts ont besoin d'un endroit où résider, et ce lab en ajoute un.

**Vos entrées `gcs_volumes` sont ajoutées au point de montage `/data`.** Le socle combine votre liste et celle du module par `name`. Seule une entrée nommée `storage` remplace le point de montage du module, n'utilisez donc pas ce nom : avec un autre chemin, Audiobookshelf démarrerait sur le disque vide du conteneur. *Lu dans le code.*

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", versioning_enabled = false },      # a bucket for audiobook files
]
gcs_volumes = [
  # The media bucket; bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/audiobooks", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et une nouvelle révision avec les deux volumes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|mountOptions"
# expect gcs-$SERVICE-storage at /data and gcs-$SERVICE-media at /audiobooks
```

Importez un dossier de livres audio (par exemple un enregistrement du domaine public) dans le bucket de médias :

```bash
gcloud storage cp -r "<local-book-folder>" "gs://gcs-$SERVICE-media/"
```

Dans Audiobookshelf, créez une bibliothèque avec le dossier `/audiobooks` et lancez une analyse ; le livre apparaît.

**Écriture → nouvelle révision → relecture.** Forcez une nouvelle révision :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Reconnectez-vous : l'utilisateur root, la bibliothèque et le livre analysé doivent toujours être présents. (La prochaine **mise à jour** supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.) *Points de montage GCS Fuse vérifiés sur `Odoo_CloudRun` ; sur Audiobookshelf, un test précédent (2026-09-10) a prouvé que l'utilisateur root survit à une nouvelle révision forcée — une bibliothèque de médias ne faisait pas partie de ce test.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.
- Définissez le point de montage des médias sur `readonly = true` si Audiobookshelf ne doit jamais modifier vos fichiers (il ne pourra alors pas écrire de métadonnées intégrées ni d'imports dans cette bibliothèque).
- `enable_nfs = true` monterait le partage NFS partagé sur `nfs_mount_path` (`/mnt/nfs`), qu'Audiobookshelf n'utilise pas à moins d'y pointer une bibliothèque. *Non testé.*

#### Points de vigilance {#watch-out-for-8}

- **Ne nommez pas une entrée `gcs_volumes` `storage`** (ci-dessus). Si vous l'avez fait, les données sont en sécurité dans le bucket ; la suppression de l'entrée rétablit le point de montage `/data` lors de la révision suivante.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy` est défini sur true par défaut) — y compris vos livres audio importés. Le bucket `storage` est ajouté par le module lui-même et n'est pas affecté.
- L'analyse d'une bibliothèque volumineuse via GCS Fuse est lente, et la progression de l'écoute est écrite dans SQLite sur le même type de montage. La lecture prolongée n'a pas été testée sur cette configuration.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-media and the audiobooks in it
gcs_volumes     = []     # the module's own /data mount stays
```

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » du module et les vérifications qui la
> maintiennent cohérente.

**Ce que vous allez faire :** confirmer qu'il n'y a ni base de données Cloud SQL ni proxy · voir le plan refuser la rotation ·
découvrir quels champs de ce groupe n'ont aucun effet sur ce module.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Non référencé — Audiobookshelf n'a pas de base de données SQL ; database_type est défini sur NONE par Audiobookshelf_Common. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Audiobookshelf n'a pas de base de données. Transmis au socle pour des raisons de compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie la rotation automatisée du mot de passe de base de données. Non applicable — Audiobookshelf n'a pas de base de données. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après une rotation du mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — Audiobookshelf n'a pas de base de données. (ex. : 90) |

**Ce qui s'applique ici.** La configuration d'Audiobookshelf fixe `database_type = "NONE"`, et le
socle récupère le type de base de données à partir de la configuration de l'application et non du formulaire : le
champ `database_type` est transmis mais ignoré, donc sa modification ne provisionne rien (le même
comportement a été observé sur AdGuardHome_CloudRun lors d'un test précédent). Sans base de données,
le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun job de base de données.
`database_password_length` ne modifie donc rien (son avertissement décrit une base de données que ce
module ne possède pas), et `rotation_propagation_delay_sec` n'est lu que lors d'une rotation. Le proxy Cloud
SQL est désactivé dans le wrapper lui-même (`enable_cloudsql_volume = false` dans
`Audiobookshelf_CloudRun/main.tf`).

#### Étape 1 — Configurer {#step-1--configure-10}

Soumettez ceci et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. L'opération échoue au stade du plan avec l'erreur *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."* ; rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                         # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

Le service intègre bien `DB_NAME` et `DB_USER` (tous deux correspondant au nom du service), `DB_PORT = "0"` et un
champ `DB_HOST` vide : le socle les injecte quel que soit le type de base de données (mesuré sur
AdGuardHome_CloudRun lors d'un test précédent). Audiobookshelf ne les lit pas. *`database_type = "NONE"` avec
`enable_cloudsql_volume = false` est prouvé sur `App_CloudRun` ; non réexécuté sur Audiobookshelf.*

#### Points de vigilance {#watch-out-for-9}

- La règle de validation lit le champ `database_type` du formulaire. Lui attribuer un moteur permettrait à la rotation
  de contourner sa vérification au moment du plan alors que le socle ne provisionne toujours aucune base de données ; laissez-le
  sur `NONE`.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et périodiques aux côtés d'Audiobookshelf.

**Ce que vous allez faire :** ajouter une paire de jobs d'initialisation enchaînés · ajouter un job nocturne qui monte le
bucket `/data` et rapporte sa taille · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Cloud Run exécutés pendant le déploiement. Audiobookshelf ne nécessite aucun job d'initialisation par défaut ; fournissez uniquement des jobs pour le chargement de données personnalisées ou des tâches de migration. |
| `cron_jobs` | `[]` | Yes | Tâches planifiées récurrentes déployées en tant que jobs Cloud Run. (ex. pour les tâches de maintenance de la bibliothèque). |

Audiobookshelf ne possède **aucun job d'initialisation par défaut** — le serveur crée sa base de données au premier
démarrage — il n'y a donc rien à redéfinir. Les jobs s'exécutent en tant que Jobs Cloud Run distincts ; ils peuvent monter le même
volume `storage` (`mount_gcs_volumes = ["storage"]`) mais ne doivent y accéder en lecture que pendant que le service est
en cours d'exécution, car SQLite sur GCS Fuse ne gère pas le verrouillage entre les deux.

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
  command = ["/bin/sh", "-c"], args = ["du -sh /data/config /data/metadata && ls -l /data/config"]
  mount_gcs_volumes = ["storage"]                         # the module's /data volume, by name
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-data-size` ainsi que le déclencheur
Cloud Scheduler, et exécute les deux jobs d'initialisation dans l'ordre. Le service lui-même n'est pas modifié. Environ 5 minutes.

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

Résultat attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; le planificateur est `ENABLED`
avec votre expression cron ; l'exécution manuelle journalise les tailles des répertoires de configuration et de métadonnées. *Vérifié sur
`Odoo_CloudRun`, pour l'ordre des jobs du lab 13 et
le planificateur ; non réexécuté sur Audiobookshelf.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Transformez le job cron en une copie nocturne du bucket de données (Lab 7) avec
  `image = "gcr.io/google.com/cloudsdktool/google-cloud-cli:slim"` et
  `args = ["gcloud storage cp -r gs://<storage-bucket>/* gs://<backups-bucket>/nightly/"]`
  (noms de bucket littéraux — Cloud Run n'interpole pas `$(VAR)`). *Code uniquement.*

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.
- `mount_gcs_volumes` nomme un volume issu de la liste des volumes GCS du service. Le volume `storage`
  du module reste dans cette liste lorsque vous ajoutez le vôtre lors du Lab 11.
- N'écrivez pas dans `/data` depuis un job pendant que le service est en cours d'exécution.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes `/healthcheck` d'Audiobookshelf, voir quels champs de sonde sont actifs, puis ajouter un test de
> disponibilité et votre propre alerte.

**Ce que vous allez faire :** lire les sondes actives · ajouter un test de disponibilité (uptime check) sur `/healthcheck` · ajouter une alerte sur le volume de requêtes ·
voir quels champs de sonde sont inertes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (Lab 2) si
vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Yes | Configuration pour la sonde de démarrage (startup) de Cloud Run. Audiobookshelf renvoie un code 200 sans authentification sur /healthcheck une fois prête. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthcheck", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Yes | Configuration pour la sonde de vivacité (liveness) de Cloud Run. Utilise /healthcheck (point de terminaison de santé sans authentification d'Audiobookshelf). Exemple : &#123; enabled = true, type = "HTTP", path = "/healthcheck", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Yes | Configuration alternative de la sonde de vivacité. Utilise /healthcheck (point de terminaison de vivacité dédié d'Audiobookshelf). |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration d'un test de disponibilité (uptime check) Google Cloud Monitoring pour le service Audiobookshelf. |
| `alert_policies` | `[]` | Yes | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Les sondes actives proviennent de `startup_probe` et `liveness_probe`**, que la configuration
d'Audiobookshelf transmet au socle :

- `startup_probe` — **HTTP** `GET /healthcheck`, délai initial de 15 s, toutes les 10 s, jusqu'à 10 échecs.
- `liveness_probe` — **HTTP** `GET /healthcheck`, délai initial de 30 s, toutes les 30 s, 3 échecs.

`startup_probe_config` et `health_check_config` sont déclarés et transmis, mais le socle
utilise plutôt les sondes de la configuration de l'application, de sorte que leur modification n'a aucun effet sur la
révision.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/healthcheck", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "audiobookshelf-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

`min_instance_count` vaut déjà 1, le test de disponibilité est donc créé (le socle l'omet sur un
service se réduisant à zéro).

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre
politique d'alerte ; la révision reste inchangée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path /healthcheck on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /healthcheck 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~audiobookshelf-request-volume" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_CloudRun` ; non réexécuté sur Audiobookshelf.*

#### Pour aller plus loin {#explore-further-9}

- Modifiez `health_check_config.path` en `/nope` et appliquez : la sonde de vivacité de la révision
  appelle toujours `/healthcheck`. C'est le champ inerte, ainsi démontré.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors même que le service est sain.
- Définir `min_instance_count = 0` (Lab 4) supprime le test de disponibilité lors du prochain apply — un test
  effectué sur un service se réduisant à zéro signalera soit qu'il est hors ligne pendant son sommeil, soit le maintiendra actif.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement si un tel périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. Les journaux d'audit ne nécessitent rien en externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR du sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont enregistrées dans les logs mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge. |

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

**Update** (~3 à 5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le log affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

S'il existe un périmètre en mode simulation (dry-run), lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-10}

- Lisez le mot de passe de l'administrateur (Tâche 2) ou un secret que vous avez créé (Lab 6) et recherchez son entrée dans Logs Explorer — les entrées d'accès aux données n'existent que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-12}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

*Vérifié le `App_CloudRun`, journalisation d'audit et chemin d'évitement de VPC-SC ; non réexécuté sur Audiobookshelf.*

#### Rétablir {#revert-13}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente qui est saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées de min/max instances et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Conservez `max_instance_count = 1` (Lab 4).

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; l'image du conteneur intermédiaire est reconstruite par Cloud Build et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~audiobookshelf" --format="value(name.basename())"   # the administrator's password, plus any you added
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # the files backup job and your jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud storage du -s "gs://gcs-$SERVICE-storage"                                                   # the database and metadata
   ```

5. **Copiez le bucket de données avant des modifications risquées** (un changement de version, une modification du stockage, une suppression) — le Lab 7 indique la commande. Il n'y a pas de job de base de données à relancer.

6. **Attention aux quotas régionaux.** Un service always-on (toujours actif) mobilise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro réinstance tout en continuant à signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou le Logs Explorer :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-data-size\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres du Logs Explorer :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Recherchez dans les logs du service `SQLITE`, `database is locked` ou `malformed` — les messages qu'un problème SQLite sur le point de montage GCS Fuse produirait.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre de réinstances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une réinstance chaude (Lab 14) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les types de pannes que vous êtes le plus susceptible de rencontrer. Ce sont des diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. Un `container_port` erroné (il doit être 80) ou une sonde de santé (startup probe) sur un chemin que l'application ne dessert pas empêche la révision de devenir prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans logs de conteneur :** lisez le titre de la page (Lab 5) — réponse de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le front-end comme `/healthz`), ou 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Vos comptes et bibliothèques ont disparu et seul `admin` avec le mot de passe généré peut se connecter :** `/data` n'est pas monté. Vérifiez les montages de volumes de la révision (Tâche 2, étape 2) ; la cause habituelle est une entrée `gcs_volumes` personnelle nommée `storage` avec un autre chemin (Lab 11). Les données sont toujours dans `gcs-$SERVICE-storage`.
- **Révision rejetée mentionnant `PORT` :** une variable d'environnement nommée `PORT` a été ajoutée (Lab 6). Cloud Run la définit lui-même ; supprimez-la.
- **`database is locked` ou `malformed` dans les logs :** deux rédacteurs sur le fichier SQLite — vérifiez `max_instance_count = 1` et qu'aucun `traffic_split` n'est défini (Lab 4).
- **Échec du job d'initialisation :** listez les exécutions et lisez les logs de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/healthcheck` (Lab 14). Aucun test de disponibilité du tout : `min_instance_count` a été abaissé à 0 (Lab 4).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor mettent 5 à 10 minutes à prendre effet après l'apply (Lab 10).
- **L'apply échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes-fous se déclenchent avant qu'un quelconque changement ne soit effectué (Labs 2, 5, 10).
- **Échec du build ou de la mise en miroir de l'image :** examinez l'historique de Cloud Build pour consulter le log du build en échec sous Cloud Build → History. Un tag `application_version` inexistant provoque cet échec.
- **403 / erreurs d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière (fence) activée, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans logs lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est épuisé par les services always-on ; réduisez la voilure des autres services avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les particularités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (corbeille) (**Delete** [supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [supprimer]) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cela supprime tout ce que le module a créé — le service Cloud Run, le bucket de stockage **et la base de données qu'il contient** (`force_destroy`), tout bucket multimédia ajouté lors du lab 11 **avec vos livres audio**, le bucket de sauvegardes, les jobs Cloud Run et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici. Téléchargez d'abord une copie de `gcs-$SERVICE-storage` (et de votre bucket multimédia) si vous souhaitez les conserver.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Élément | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans conséquence |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer auprès de votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une règle d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** (supprimer).

---

### Notes propres à Audiobookshelf pour les tâches 3 à 6 {#audiobookshelf-specific-notes-for-tasks-36}

- **L'état de votre serveur réside dans le bucket.** `gcs-$SERVICE-storage` contient `config/` (la base de données SQLite : utilisateurs, bibliothèques, progression d'écoute) et `metadata/` (les couvertures, le cache et les sauvegardes propres au serveur). Une copie de ce bucket constitue une sauvegarde complète du serveur, et la suppression du déploiement le supprime. Les fichiers de livres audio se trouvent là où vous les avez montés (lab 11).
- **Un seul rédacteur.** Conservez `max_instance_count = 1` et évitez `traffic_split` ; chacun d'eux ajouterait une deuxième instance écrivant dans le même fichier SQLite via GCS Fuse.
- **Premier accès.** Connectez-vous en tant que `admin` avec le mot de passe généré depuis Secret Manager (sortie `admin_password_secret`) et modifiez-le dans l'interface web.
- **N'ajoutez jamais `PORT`.** Audiobookshelf écoute sur le port `PORT` injecté par Cloud Run à partir de `container_port = 80` ; une variable explicite `PORT` est rejetée par Cloud Run.
- **Mises à niveau.** Modifiez `application_version` (lab 3) ; le wrapper est reconstruit par Cloud Build. Copiez d'abord le bucket.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit. Bon nombre d'entre elles ne sont déclarées que pour refléter le socle : `Audiobookshelf_CloudRun/main.tf` ne les transmet pas, les modifier n'a donc aucun effet — ces lignes le signalent. Les alias `db_*_env_var_name` sont transférés, mais sans base de données, ils ne feraient que répéter les valeurs fictives `DB_*` décrites dans le lab 12.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. (ex. : « Audiobookshelf Cloud Run : Déploie le serveur de livres audio et de podcasts Audiobookshelf sur Google Cloud Run. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'humain pour l'interface de confirmation de déploiement) afin de déterminer quels commutateurs create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés correspondent de manière biunivoque aux noms de variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux (false) pour le parcours de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est celle que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. (ex. : 50) |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Impose que le module Services_GCP soit déployé avant ce module. Si défini sur vrai (true), le déploiement échoue au moment de la planification avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | `false` | Oui | **Non transmis — `Audiobookshelf_CloudRun/main.tf` transmet `enable_cloudsql_volume = false` au socle quelle que soit la valeur définie ici.** Injecte un conteneur side-car Cloud SQL Auth Proxy. Audiobookshelf n'utilise pas Cloud SQL. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mode d'application de Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de révisions Cloud Run à conserver. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin de socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run en plus de CLOUDRUN_SERVICE_URL standard. Laissez vide pour n'injecter que CLOUDRUN_SERVICE_URL. (ex. : 'NC_PUBLIC_URL') |
| `additional_containers` | `[]` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Conteneurs SIDECAR au sein du pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les side-cars que l'application doit atteindre via un protocole non HTTP / de boucle locale (loopback) que la communication de service à service de Cloud Run ne peut pas acheminer, par ex. une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée/ingress) démarre après chaque side-car dont le paramètre startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par ex. pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale. À utiliser pour les architectures de type side-car telles qu'un service Redis dédié, un worker ou un proxy dont dépend l'application principale. L'URL de chaque service supplémentaire peut être injectée dans l'application principale en tant que variable d'environnement à l'aide de output_env_var_name. Exemple : [&#123; name = "worker", image = "my-worker:latest", port = 8080, output_env_var_name = "WORKER_URL" }]. |
| `application_database_name` | `"crappdb"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_db', 'crm_production') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'utilisateur de la base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_user', 'crm_svc') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `application_description` | voir `variables.tf` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Brève description de l'objet de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme. (ex. : 'API backend pour l'application mobile') |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_build_config` | voir `variables.tf` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Configuration de build pour Cloud Build lorsque container_image_source est 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `container_image` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** URI complet de l'image de conteneur à déployer sur Cloud Run. Utilisé directement lorsque container_image_source est 'prebuilt', ou comme référence d'image de base lors de la mise en miroir. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello', 'nginx:latest') |
| `container_image_source` | `"custom"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une URI d'image existante, ou 'custom' pour construire l'image à partir du code source à l'aide de Cloud Build. (ex. : 'prebuilt' ou 'custom') |
| `container_resources` | voir `variables.tf` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Limites de ressources CPU et mémoire pour le conteneur. cpu_limit accepte les millicores (ex. : '1000m' = 1 vCPU). memory_limit accepte les Mi ou Gi (ex. : '512Mi', '2Gi'). Les requêtes (requests) sont facultatives et prennent par défaut les valeurs des limites. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi" }. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Permet l'installation des plugins MySQL répertoriés dans mysql_plugins une fois la base de données approvisionnée. S'applique uniquement lorsque database_type est une variante MySQL (ex. : 'MYSQL', 'MYSQL_8_4'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (valide que database_type est une variante MySQL lorsque la valeur est vraie). L'installation des plugins est injectée à partir de la configuration du module d'application lorsque ce module de socle est appelé depuis un wrapper ; définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet. |
| `enable_postgres_extensions` | `false` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Permet l'installation des extensions PostgreSQL répertoriées dans postgres_extensions une fois la base de données approvisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL (ex. : 'POSTGRES', 'POSTGRES_17'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (valide que database_type est une variante PostgreSQL lorsque la valeur est vraie). La liste des extensions et l'indicateur d'activation sont injectés depuis la configuration du module d'application lorsque ce module de socle est appelé depuis un wrapper tel que Django_CloudRun ; définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet. |
| `enable_redis` | `false` | Oui | **Non transmis — `Audiobookshelf_CloudRun/main.tf` transmet `enable_redis = false` au socle quelle que soit la valeur définie ici.** Audiobookshelf n'utilise pas Redis. |
| `job_execution_wait_timeout` | `900` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant de s'interrompre. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai externe du build. Définissez cette valeur au moins sur les temps de timeout de la tâche du job (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** ID de secret Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (renforcement de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) en cas d'appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Obligatoire lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de volume Kubernetes / Cloud Run utilisé pour le montage NFS. À remplacer lorsqu'un déploiement nécessite un deuxième partage NFS avec un nom de volume distinct. (ex. : 'nfs-data-volume', 'nfs-media-volume') |
| `postgres_extensions` | `[]` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Remplacement pour le CIDR du sous-réseau principal VPC intégré. Lorsqu'il est vide (par défaut), le socle déduit un /24 unique par déploiement à partir de l'ID de déploiement aléatoire. Définissez sur la valeur précédemment appliquée (ex. : '10.200.0.0/24') sur les déploiements existants pour éviter le remplacement de ressources. |
| `redis_auth` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant qu'elle est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois définie, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `redis_host` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est à vrai (true). Laissez vide pour utiliser par défaut l'adresse IP du serveur NFS. (ex. : '10.0.0.5', 'redis.internal.example.com') |
| `redis_port` | `"6379"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Port TCP du serveur Redis injecté en tant que variable d'environnement REDIS_PORT. Utilisé uniquement lorsque enable_redis est à vrai (true). (ex. : '6379') |
| `sql_instance_base_name` | `"app-sql"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de base pour l'instance Cloud SQL intégrée créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité entre les déploiements. (ex. : 'app-sql') |
| `sql_instance_name` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom d'une instance Cloud SQL existante à utiliser. Lorsqu'il est défini, le déploiement cible directement cette instance au lieu d'en découvrir une automatiquement. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP ou utiliser l'instance intégrée créée par ce déploiement. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution d'Audiobookshelf sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommage du nom d'affichage et de la description de l'application, épinglage de `application_version` et suivi de la nouvelle image et de la révision produite |
| Lab 4 — Runtime et mise à l'échelle | Dimensionnement du processeur et de la mémoire, compréhension des raisons pour lesquelles Audiobookshelf exécute exactement une instance, et ajout de libellés sur le service |
| Lab 5 — Ingrès, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout de la connexion Google devant Audiobookshelf |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et provenant de Secret Manager, observation du déplacement automatique d'une variable nommée selon un identifiant vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Observation de ce que copie la sauvegarde planifiée lorsqu'il n'y a pas de base de données, et de la manière de copier les données d'Audiobookshelf hors de son bucket |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la politique correspondante ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Compréhension des raisons pour lesquelles les scripts SQL personnalisés sont refusés sur Audiobookshelf, qui ne possède pas de base de données SQL |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placement d'un équilibreur de charge HTTPS global, d'un WAF et d'un CDN devant Audiobookshelf, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Relecture du point de montage `/data`, ajout d'un bucket de médias monté à côté de celui-ci en tant que bibliothèque de livres audio, et vérification que les données survivent à une nouvelle révision |
| Lab 12 — Backend de base de données | Compréhension de la configuration « sans base de données » d'Audiobookshelf et des protections au moment du plan qui garantissent sa cohérence |
| Lab 13 — Jobs et tâches planifiées | Ajout de vos propres jobs d'initialisation chaînés et d'un job planifié qui rapporte la taille du point de montage des données |
| Lab 14 — Observabilité et santé | Lecture des sondes `/healthcheck` d'Audiobookshelf, observation des champs de sonde actifs, et ajout d'un test de disponibilité et d'une alerte personnalisée |
| Lab 23 — VPC Service Controls et journalisation d'audit | Activation de la journalisation d'audit détaillée, et tentative de mise en place d'un périmètre VPC-SC, avec vérification de sa création effective |
