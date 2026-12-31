---
title: "Element sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Element sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Element_CloudRun.md @ ce7fdd13 sha256:b15969ee1587 -->

# Element sur Cloud Run — Guide de lab {#element-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Element_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 20 à 30 minutes, dont la plus grande partie passée à attendre le build de l'image ; chaque lab de fonctionnalité 5 à 30 minutes ; l'ensemble des labs de bout en bout environ 5 heures.

Element est le client web de référence pour **Matrix**, le protocole de messagerie ouvert. C'est une application monopage statique : le navigateur la télécharge, puis communique directement avec un **homeserver** Matrix (tel que Synapse), qui détient tous les comptes, salons et messages. Le module **Element sur Cloud Run** construit une petite image conteneur wrapper avec Cloud Build (`FROM vectorim/element-web:<tag>`, le tag provenant de `application_version` ; le `latest` par défaut résout vers le `v1.12.38` épinglé) et l'exécute en tant que service Cloud Run v2 (gen2, 1 vCPU / 512 Mio, CPU basé sur les requêtes, **0 à 3 instances**) servant nginx sur le port **80**. Le wrapper ajoute un script de point d'entrée unique : au démarrage du conteneur, il écrit la configuration d'exécution d'Element, `/app/config.json`, à partir de deux variables d'environnement définies par le module — `HOMESERVER_URL` et `HOMESERVER_NAME`, tirées de `homeserver_url` et `homeserver_name` — puis démarre nginx.
Laissées vides (valeurs par défaut), elles reviennent au homeserver **public matrix.org** (`https://matrix-client.matrix.org`, nom du serveur `matrix.org`) ; le formulaire l'indique.

Il n'y a **pas de base de données, pas de bucket de stockage propre à l'application, pas de secret et pas de job** : Element ne conserve rien sur le serveur. C'est un wrapper léger — les éléments spécifiques à Element (le Dockerfile wrapper et le point d'entrée, le port et les sondes `/`) proviennent de la configuration partagée de l'application Element, et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_CloudRun.

> **Element a besoin d'un homeserver.** Seul, ce module vous fournit un client pour matrix.org. Pour auto-héberger l'ensemble de la pile de chat, déployez d'abord **Synapse** et pointez `homeserver_url` vers sa sortie `api_url`. Le catalogue de solutions fait exactement cela : dans *Secure Team Communications*, Synapse est la vague 1 et Element la vague 2, et dans *Learning Management Platform* les vagues 4 et 5, chacune avec `wires_from: [Synapse]` — la vague du producteur étant strictement inférieure à celle du consommateur.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, pas Matrix lui-même. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut, vérifier le client et sa configuration générée, et se connecter via celui-ci. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numérotés par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière. Les groupes de sauvegarde, de SQL personnalisé, de base de données et de Redis n'ont rien à traiter dans un client statique ; leurs labs expliquent pourquoi et montrent les protections.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Element avec les valeurs par défaut, lire son `config.json` généré et trouver chaque ressource créée | 20–30 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Element sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Cloisonnement uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pointer Element vers votre propre homeserver Matrix, épingler le `application_version` et tracer la nouvelle image et révision | 15–20 min | Non | Une URL de homeserver (Synapse ou tout autre serveur Matrix) |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, passer de zéro à trois instances, basculer vers l'image préconstruite en amont et voir ce qu'elle perd, et répartir le trafic entre les révisions | 30–40 min | Faible | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant Element | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et issues de Secret Manager, voir une variable nommée d'après un identifiant de secret être déplacée automatiquement dans Secret Manager, et voir les champs de rotation refuser un module sans base de données | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Comprendre pourquoi la sauvegarde de base de données n'a rien à sauvegarder ici, et constater que le paramètre de rétention n'a aucun effet | 10 min | Non | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour CI/CD : dépôt GitHub + token ou installation d'App |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Voir le plan refuser les scripts SQL personnalisés sans bucket, et comprendre pourquoi la protection de base de données d'Element ne se déclencherait pas | 5 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Element, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Voir pourquoi Element n'a pas besoin de stockage, et ajouter quand même un bucket et un montage GCS Fuse pour les relire | 20 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » d'Element et le seul champ de base de données restant sur le formulaire | 10 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui vérifie la configuration du client | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes `/` d'Element, et ajouter un test de disponibilité (qui nécessite une instance chaude) et une alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir les champs Redis injecter des variables qu'un client statique ne lit jamais, et la protection au moment du plan sur ces derniers | 10 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Element depuis la plateforme RAD, lire la configuration qu'il génère au démarrage, vous connecter
- à un homeserver Matrix par son intermédiaire et localiser chaque ressource qu'il provisionne.
- Pointer Element vers votre propre homeserver et expliquer où résident réellement les données de chat.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en
- relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés
  dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même
  en premier — la plateforme détecte automatiquement s'il existe déjà dans le
  projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiés ensuite via **Mettre à jour** sur la page du déploiement après avoir coché **Activer le mode avancé**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Déploiements** (Deployments), ouvrez votre déploiement, cliquez sur **Mettre à jour** (Update), cochez **Activer le mode avancé** (Enable advanced mode) pour afficher tous les groupes, modifiez les entrées indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab montrent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'*Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — à moins qu'un lab n'indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire. Veillez donc à répéter vos propres saisies précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply vert prouve seulement que Terraform s'est terminé. Chaque étape de *vérification* lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'end-point. Les tests de groupe sur ce module ont révélé que plusieurs paramètres s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais dans le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Element (Cloud Run)** dans la liste des **Modules de la plateforme** (Platform Modules) et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut (ou définissez `homeserver_url` et `homeserver_name` dès maintenant si vous exécutez déjà un homeserver — Lab 3), puis cliquez sur **Déployer le module** (Deploy Module). Examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (Deployment Confirmation) et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image conteneur avec Cloud Build (`FROM vectorim/element-web:v1.12.38`
   pour l'image par défaut `latest`, plus le script de point d'entrée) et démarre le service. Il n'y a
   pas de base de données, pas de secret et pas de job d'initialisation, donc un premier déploiement prend environ **10 à 15
   minutes**, la majeure partie correspondant au build de l'image.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom, afin que les commandes continuent
   à fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~element" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 512 Mo, UC basée sur les requêtes (request-based CPU), 0 à 3 instances (elle passe à
zéro en cas d'inactivité — `min_instance_count = 0` est un champ masqué du groupe 0), gen2, trafic entrant public
(`all`), délai d'attente de 60 s, pas de base de données (`database_type = "NONE"`, `enable_cloudsql_volume = false`),
pas de NFS, pas de Redis, pas de bucket de stockage propre (`create_cloud_storage = false`) et un bucket que
le socle crée systématiquement, `gcs-$SERVICE-backups`.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisé comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) — la limite est fixée par la limite GCP de 30 caractères pour l'ID de compte de service. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez qu'Element répond avec le vrai client, et pas seulement avec nginx. Les deux sondes appellent `/` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"            # expect 200
   curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"            # expect <title>Element</title>
   ```

   La première requête après une période d'inactivité subit un démarrage à froid (le service passe à zéro).
   *`/` a renvoyé 200 le 2026-09-09 et 200 avec `<title>Element</title>` le
   2026-09-16.*

2. Lisez la configuration générée par le point d'entrée — ce fichier représente toute la surface du produit :

   ```bash
   curl -s "$SERVICE_URL/config.json" | python3 -m json.tool
   ```

   Avec les valeurs par défaut, attendez-vous à `"base_url": "https://matrix-client.matrix.org"` et
   `"server_name": "matrix.org"` sous `default_server_config` → `m.homeserver`, ainsi qu'à
   `"brand": "Element"`. *Ce sont les valeurs lues lors d'un test précédent le 2026-09-16.*

3. Vérifiez ce que le module a fourni au conteneur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'].startswith('HOMESERVER') or x['name'] in ('PORT','DB_HOST')}); \
   print(c['ports'], c.get('volumeMounts', []))"
   ```

   Attendu : `HOMESERVER_URL` et `HOMESERVER_NAME` tous les deux **vides** (le point d'entrée considère qu'une valeur vide
   signifie non défini et se replie sur matrix.org), un `DB_HOST` vide, pas de `PORT`, le port de conteneur `80` et
   aucun montage de volume.

4. Ouvrez `$SERVICE_URL` dans un navigateur. Element affiche sa page d'accueil. Il n'y a **aucun compte sur
   Element lui-même** : **Se connecter** (Sign in) ou **Créer un compte** (Create account) communique avec le homeserver situé dans `config.json` —
   matrix.org par défaut, un service tiers dont les conditions d'utilisation s'appliquent alors à vous. Pour conserver vos comptes
   et vos messages dans votre propre projet, pointez d'abord Element vers votre propre Synapse (Lab 3).

Ce que la baseline a provisionné, en une seule vue :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # none
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"                                # none
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                                   # gcs-$SERVICE-backups
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Element sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · lire le fonctionnement de la barrière optionnelle d'interdiction IAM (IAM-deny) et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires des alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous SON PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et traits d'union) au lieu du compte partagé par les tenants cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et qu'elles ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement d'un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (IAM deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé par le tenant perd ses accès à l'échelle du projet sur ces éléments. Nécessite dedicated_service_account_id. Le déployeur doit disposer de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources protégées de cette application lorsque fence_enabled est activé : la personne qui la déploie et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "media" } # lowercase keys/values
dedicated_service_account_id = "element-lab-sa"          # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: element-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~element-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Element still serves under the new identity
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets des applications du tenant ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Lisez la politique IAM du bucket de sauvegardes pour voir l'attribution par bucket :
  `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-backups"`. (Element n'a pas de secrets ni de bucket de données propre.)
- **Barrière (parcours en lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan évalue d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est absent, **l'opération échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette modification lors d'une période calme. Effacer cette valeur fait revenir Element sur le compte partagé. Element n'appelle lui-même aucune API Google, l'identité importe donc principalement pour les jobs que vous ajoutez (Lab 13).
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors d'une suppression (destroy)** (le compte est rattaché à l'application) ; le compte partagé du tenant ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Le retour arrière du compte crée une nouvelle révision s'exécutant en tant que compte partagé ; le compte dédié est supprimé par l'apply.

*Compte de service dédié vérifié sur `Odoo_CloudRun` ; la barrière n'y a pas non plus été testée (elle nécessite des rôles d'organisation) ; non réexécuté sur Element.*

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** pointer Element vers votre propre homeserver Matrix et suivre une montée de version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir `homeserver_url` et `homeserver_name` et les relire depuis `config.json` · augmenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** l'URL client d'un homeserver Matrix — la sortie `api_url` d'un déploiement Synapse, ou tout homeserver de votre choix.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"element"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (ex. : 'element') |
| `application_version` | `"latest"` | Oui | Étiquette d'image Element appliquée au conteneur et utilisée pour le suivi du déploiement. 'latest' résout vers une étiquette element-web épinglée et jugée stable au moment du build. (ex. : 'latest', 'v1.12.38') |
| `homeserver_url` | `""` | Oui | URL de base du homeserver Matrix auquel Element se connecte. Écrite dans /app/config.json au démarrage du conteneur. Laissez vide pour utiliser par défaut le homeserver public matrix.org. (ex. : 'https://matrix.example.org') |
| `homeserver_name` | `""` | Oui | Nom du serveur Matrix (identité de délégation) annoncé par Element, généralement le domaine nu de votre homeserver. Laissez vide pour utiliser 'matrix.org' par défaut. (ex. : 'example.org') |

**Ce que font les champs Element de ce groupe :**

- `homeserver_url` et `homeserver_name` sont injectés en tant que `HOMESERVER_URL` et `HOMESERVER_NAME`, puis écrits dans `/app/config.json` par le point d'entrée **au démarrage du conteneur**, si bien qu'une modification nécessite seulement une nouvelle révision et non un nouveau build. Les valeurs vides reviennent par défaut à `https://matrix-client.matrix.org` et `matrix.org`. `homeserver_url` est l'adresse appelée par Element (l'API client du homeserver) ; `homeserver_name` est le nom du serveur dans les identifiants d'utilisateur tels que `@alice:example.org`, généralement le domaine nu. Ils sont écrits tels quels — Element ne les vérifie pas.
- `application_version` est l'étiquette `vectorim/element-web` avec laquelle l'image du wrapper est construite `FROM`. Elle est passée en tant qu'argument de build `ELEMENT_VERSION` (et non `APP_VERSION`, que le socle définit lui-même). `latest` est convertie vers la valeur épinglée `v1.12.38` ; toute autre valeur est utilisée telle quelle, utilisez donc le format d'étiquette amont avec le préfixe `v`.
- Le nom d'affichage et la description ne se trouvent pas sur ce formulaire : `application_display_name`, `display_name` et `description` sont des champs du groupe 0 que le wrapper ne transmet pas (consultez l'[Annexe](#appendix--group-0-platform-wiring-variables)).

#### Étape 1 — Configurer {#step-1--configure-1}

Trouvez d'abord l'URL client de votre homeserver (pour un déploiement Synapse via RAD, sa sortie `api_url` sur la page de déploiement), puis :

```hcl
homeserver_url      = "https://<your-synapse-host>"      # the homeserver's client API base URL
homeserver_name     = "<your-matrix-domain>"             # e.g. example.org
application_version = "<an exact vectorim/element-web tag>"   # optional; default "latest" builds v1.12.38
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** en mode avancé. Un changement de homeserver crée une nouvelle révision (l'environnement a changé) en une ou deux minutes ; un changement de version déclenche également d'abord un build **Cloud Build** de l'image du wrapper.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
curl -s "$SERVICE_URL/config.json" | python3 -m json.tool        # base_url / server_name = your values
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"       # …/element:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Ouvrez ensuite `$SERVICE_URL` dans une fenêtre de navigation privée : la page de connexion indique désormais votre homeserver.
*`config.json` reflétant les deux variables a été vérifié le 16/09/2026 avec les valeurs par défaut ; un homeserver auto-hébergé ne faisait partie d'aucun enregistrement Element. La montée de version, le build et la nouvelle révision ont été vérifiés sur `App_CloudRun`.*

#### Pour aller plus loin {#explore-further-1}

- Laissez `homeserver_name` vide tout en configurant `homeserver_url` : `config.json` associe alors votre URL à `server_name: matrix.org`, une incohérence qu'Element affichera lors de la connexion. Ces deux valeurs constituent des paramètres par défaut indépendants dans le point d'entrée.
- Un navigateur ayant déjà utilisé l'ancien homeserver peut l'avoir conservé dans son stockage local ; utilisez une fenêtre privée lorsque vous effectuez le changement.
- Comparez le condensé (digest) de l'image avant et après une montée de version : le wrapper ajoute uniquement le script de point d'entrée, de sorte que le build correspond à l'image amont plus un fichier.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; une modification crée un service flambant neuf et isole ou supprime l'ancien. (Element ne stockant aucune donnée, le coût se résume à une nouvelle URL.)
- `application_name` plus `tenant_id` doivent respecter la limite de 63 caractères pour le nommage — une vérification au moment du plan rejette les noms trop longs.
- Une étiquette inexistante fait échouer l'étape Cloud Build ; le service conserve sa révision précédente.
- Votre homeserver doit autoriser l'origine d'Element (`$SERVICE_URL`) pour les requêtes du navigateur ; l'API client de Synapse le fait normalement. Si la connexion échoue avec une erreur réseau, vérifiez le homeserver, pas Element. *Non testé ici.*

#### Rétablir {#revert-1}

```hcl
homeserver_url      = ""          # back to matrix.org
homeserver_name     = ""
application_version = "latest"
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le conteneur d'Element, configurer son scaling entre zéro et plusieurs instances, et observer ce que l'image amont pré-intégrée perdrait.

**Vous allez :** augmenter la mémoire, le plafond d'instances et le délai d'expiration des requêtes · ajouter des labels et des annotations au service · répartir le trafic entre les révisions · lire ce que fait `container_image_source = "prebuilt"`.
**Durée :** 30 à 40 min · **Coût :** faible — les instances ne sont facturées que pendant qu'elles traitent des requêtes (processeur basé sur les requêtes, scaling à zéro) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Element. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. Element est fourni sous forme de build CUSTOM léger (FROM vectorim/element-web) afin que le point d'entrée puisse injecter le fichier homeserver config.json au démarrage ; conservez 'custom'. (par ex., 'prebuilt' ou 'custom') |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Element par défaut. À surcharger lors du déploiement d'une image personnalisée ou mise en miroir. (par ex., 'us-docker.pkg.dev/my-project/my-repo/element:latest') |
| `cpu_limit` | `"1000m"` | Oui | Limite de processeur allouée à chaque instance de conteneur. Cloud Run Gen2 avec un processeur actif en permanence (always-on) requiert au moins 1 vCPU ; augmentez cette valeur en cas de trafic plus important. (par ex., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Element requiert au moins 256 Mio ; 512 Mio sont recommandés. (par ex., '512Mi', '1Gi') |
| `cpu_always_allocated` | `false` | Oui | Lorsque défini sur true, le processeur est alloué à tout moment (cpu_idle=false, facturation basée sur les instances). Par défaut à false (facturation basée sur les requêtes) : Element est un proxy de recherche sans état (stateless) sans travail d'arrière-plan en cours d'exécution, le processeur n'est donc nécessaire que lors du traitement d'une requête. |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `60` | Oui | Durée maximale en secondes que Cloud Run autorise pour qu'une seule requête se termine avant de renvoyer une erreur 504 (délai d'attente dépassé). Plage valide : 0 à 3600. (par ex., 60) |
| `max_instance_count` | `3` | Oui | Nombre maximal d'instances Cloud Run vers lesquelles effectuer un scaling. Agit comme un plafond de coûts et limite la capacité de recherche simultanée. (par ex., 3, 10) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements labellisés canari (canary) ou bleu-vert (blue-green). La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2 en clair. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de système de fichiers pour le socket Unix du proxy d'authentification Cloud SQL. Non utilisé par Element. |

**Pourquoi les valeurs par défaut sont ainsi définies.** Element sur le serveur est un serveur nginx qui distribue des fichiers statiques ; le navigateur fait tout le travail. 1 vCPU / 512 Mio est généreux pour cela, `cpu_always_allocated =
false` est correct car rien ne s'exécute entre les requêtes, et le service effectue un scaling de **zéro** à **trois** instances : n'importe quelle instance peut traiter n'importe quelle requête, car il n'y a pas d'état à partager. (Deux descriptions de champs ici ont été écrites pour une autre application — `cpu_always_allocated` qualifie Element de « proxy de recherche sans état » et `max_instance_count` mentionne la « capacité de recherche » ; les valeurs restent judicieuses pour un client statique.) `min_instance_count` est un champ masqué du groupe 0 défini par défaut sur `0` ; ne le définissez sur `1` que si le démarrage à froid lors de la première visite vous dérange.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "1000m"                 # unchanged; keep ≥ 1000m if you ever turn on cpu_always_allocated
memory_limit        = "1Gi"
max_instance_count  = 5
timeout_seconds     = 120
service_labels      = { tier = "frontend" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Une nouvelle révision est créée (les ressources, labels et annotations font partie du modèle). Environ 2 à 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Attendu : `memory: 1Gi`, `maxScale: '5'`, pas de `minScale` (ou `'0'`), `cpu-throttling: 'true'`, `execution-environment: gen2`, `timeoutSeconds: 120`, ainsi que votre label et votre annotation. *Vérifié le `App_CloudRun` ; `min_instance_count = 1` atteignant le service en tant que `minScale=1` a été vérifié sur Element lors d'un test précédent (2026-09-09).*

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic (Traffic split).** Element est sans état (stateless), il est donc sûr de répartir le trafic entre deux révisions ici (contrairement à un module reposant sur SQLite). Après un changement de homeserver (Lab 3), envoyez la moitié du trafic vers la révision précédente avec `traffic_split` et récupérez `/config.json` plusieurs fois pour voir les deux réponses. N'oubliez pas de supprimer la répartition du trafic.
- **Image pré-intégrée.** `container_image_source = "prebuilt"` avec `container_image = "vectorim/element-web:v1.12.38"` déploie l'image amont sans le wrapper. Rien n'écrit alors `/app/config.json` depuis `HOMESERVER_URL`, le paramètre du homeserver cesse donc de fonctionner et Element utilise la configuration par défaut de l'image amont. *Code uniquement.* Un champ `container_image` vide avec `prebuilt` fait échouer le plan (plan).

#### Points de vigilance {#watch-out-for-2}

- `container_port` (groupe 0) doit rester `80` : le nginx du wrapper y écoute et les deux sondes l'appellent. N'ajoutez pas de variable d'environnement `PORT` (Lab 6).
- `cloudsql_volume_mount_path` et `container_protocol` n'ont rien à gérer ici (pas de base de données ; nginx sert du HTTP/1.1).
- Maintenez `cpu_limit` à `1000m` ou au-delà si vous activez `cpu_always_allocated` — Cloud Run rejette une configuration inférieure à un vCPU avec un processeur actif en permanence (always-on).

#### Rétablir {#revert-2}

```hcl
memory_limit        = "512Mi"
max_instance_count  = 3
timeout_seconds     = 60
service_labels      = {}
service_annotations = {}
traffic_split       = []
```

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` d'Element et exiger une connexion Google avant quiconque ne puisse y accéder.

**Vous allez :** restreindre l'accès entrant (ingress) et observer l'erreur 404 spécifique · choisir un mode de trafic sortant (egress) · lire (ou appliquer) IAP et observer les gardes-fous au moment de la génération du plan.
**Durée :** 15 min (entrées/sorties) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs et services → Écran de consentement OAuth) — gcloud ne peut plus en créer un sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Détermine quelles sources de trafic peuvent accéder au service Cloud Run. Utilisez 'all' pour l'Internet public, 'internal' pour un accès restreint au VPC, ou 'internal-and-cloud-load-balancing' en présence d'un équilibreur de charge en façade. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Détermine quel trafic sortant est acheminé via le réseau VPC. Utilisez 'ALL_TRAFFIC' ou 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification par identité Google avant d'accéder à Element. Recommandé pour les déploiements internes ou réservés à l'organisation. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par le trafic entrant (ingress) (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Aucun changement de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` renvoie le code 200. *Vérifié sur `App_CloudRun` ; non réexécuté sur Element.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à Element. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Gardes-fous, sans marque OAuth :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant que quoi que ce soit ne soit modifié. C'est voulu : activer IAP supprime l'accès public lors du même apply, un échec ultérieur laisserait donc Element accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine le trafic sortant du conteneur via le VPC. Le serveur d'Element n'effectue aucun appel sortant — c'est le **navigateur** qui appelle le homeserver — cela ne change donc rien de visible ; vérifiez que le service renvoie toujours un code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais signifient des choses différentes : `404 Page not found` = trafic entrant interne (ingress) ; la page `Error 404 (Not Found)!!1` de Google = autorisation d'appel (invoker) manquante ; la page 404 propre à nginx = mauvais chemin (path).
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du Lab 10.
- IAP protège uniquement les fichiers d'Element. Le homeserver est un service distinct doté de sa propre configuration d'accès entrant ; IAP ici n'empêche personne d'utiliser le homeserver avec un autre client Matrix.
- Restreindre `ingress_settings` à `internal` rend le client inaccessible pour tous les navigateurs situés en dehors du VPC — Element étant une application de navigateur, cela s'avère rarement utile.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison d'invocation publique.

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret existant dans Secret Manager · voir une variable en clair dont le nom évoque un identifiant être convertie en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement supplémentaires en texte clair injectées dans la révision Cloud Run au moment de l'exécution. Le serveur Matrix est configuré via homeserver_url / homeserver_name ; utilisez ceci pour toute surcharge supplémentaire d'Element. (par exemple, &#123; ELEMENT_DEFAULT_THEME = "dark" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (par exemple, &#123; EXTRA_SECRET = "my-element-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet à la réplication globale de Secret Manager de se terminer. Plage valide : 0–300. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. (par exemple, '2592000s' pour 30 jours) |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job de rotation automatique des mots de passe. Non applicable à Element — laissez à false. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation de secret avant de redémarrer le service. (par exemple, 90) |

**Les deux champs de rotation de ce groupe** (`enable_auto_password_rotation`,
`rotation_propagation_delay_sec`) font pivoter un mot de passe Cloud SQL ; Element n'a pas de base de données, laissez-les donc désactivés. Sachez que le refus habituel au moment du plan ne vous protège **pas** ici : la garde du socle compare `enable_auto_password_rotation` avec le `database_type` du formulaire, et
`Element_CloudRun/main.tf` ne transmet pas `database_type` (c'est un champ masqué du groupe 0). La garde voit donc la valeur par défaut du socle (`POSTGRES`) et laisse passer la mise à jour. Ce que le socle crée ensuite sur un module sans base de données n'a pas été testé. *Code uniquement.*

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui respecte les règles d'organisation restreignant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. *Vérifié sur `App_CloudRun` ; non réexécuté sur Element.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply — ce sont des annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification ; rien n'est mis en rotation (Element n'a pas de mot de passe de base de données à faire pivoter — voir ci-dessous).
- **Ne définissez pas `HOMESERVER_URL` ni `HOMESERVER_NAME` ici** — utilisez `homeserver_url` et `homeserver_name` (Lab 3). Les deux chemins aboutissent à des variables d'environnement, et celui qui l'emporte dépend de l'ordre de fusion du socle, ce sur quoi il ne faut pas compter.
- Le nginx d'Element ignore toutes les autres variables d'environnement que vous ajoutez ; ce lab met en pratique le mécanisme de la plateforme, pas l'application.
- **Ne définissez jamais `PORT`.** Cloud Run le définit à partir de `container_port` et rejette toute révision qui le définit.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis faites un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre pourquoi la sauvegarde de base de données du socle n'a rien à sauvegarder sur ce module, et configurer le seul champ qui a encore un effet.

**Vous allez :** confirmer qu'aucun job d'export n'existe · voir que `backup_retention_days` n'a aucune action à mener · comprendre pourquoi une import ne doit pas être tentée ici. **Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les jobs de sauvegarde automatisés. Element est sans état (stateless) ; ce planning s'applique uniquement si les sauvegardes sont configurées séparément. (par exemple, '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import ponctuel lors du déploiement. Généralement non utilisé pour Element. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import de sauvegarde. Utilisez 'gcs' ou 'gdrive'. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegarde, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde à importer. (par exemple, 'sql', 'tar', 'gz') |

**Ce qui s'applique ici.** Le job d'export du socle, son planning et l'import fonctionnent sur une base de données Cloud SQL ou, pour un site sans base de données, sur son dossier situé sur le disque partagé ainsi que ses buckets. Element ne possède rien de tout cela : sa configuration définit `database_type = "NONE"`, il n'y a pas de montage NFS ni de bucket propre, le socle ne crée donc ni job `db-export` ou `files-export` ni planificateur ; `backup_schedule` ne modifie par conséquent rien. Le bucket de sauvegarde `gcs-$SERVICE-backups` est tout de même créé, et `backup_retention_days` n'a aucune action à mener : il ne s'agit pas d'une règle de cycle de vie du bucket, mais de la durée après laquelle un job de sauvegarde supprime ses propres archives, et ce site ne comporte aucun job de sauvegarde. `backup_source` et `backup_format` sont uniquement lus par une import, et `backup_uri` n'est pas transmis du tout au socle par `Element_CloudRun/main.tf` (le socle lit `backup_file`).

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Ce site ne comporte aucun job de sauvegarde, la valeur n'a donc aucune action à mener ; le service n'est pas modifié. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-db-export"   # none
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # none
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

*La configuration "sans base de données" est prouvée sur `App_CloudRun` ; non réexécutée sur Element.*

**Rien à sauvegarder.** Element ne conserve aucun état sur le serveur : l'image est reconstruite à partir du tag épinglé, et `config.json` est régénéré à partir de deux champs du formulaire à chaque démarrage. Les comptes, salons et messages résident sur le serveur (homeserver) — sauvegardez Synapse (sa base de données et ses médias), pas Element.

#### Points de vigilance {#watch-out-for-5}

- **N'essayez pas `enable_backup_import = true` ici.** Sur les modules qui transmettent `database_type`, le plan le refuse lorsque le type est `NONE` et que le site ne dispose ni d'un dossier sur le disque partagé ni d'un bucket propre. `Element_CloudRun` ne le transmet pas, de sorte que cette garde voit la valeur par défaut du socle (`POSTGRES`) et ne se déclenche pas ; le résultat sur un module sans base de données n'a pas été testé. *Code uniquement.*
- Le bucket de sauvegarde est supprimé avec le déploiement (`force_destroy`).

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire (Binary Authorization) pour le service, observer ses actions et ses limites, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion via Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre sur le service et ses équivalents · observer une règle de garde au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une version (release) de dev à staging puis à prod.
**Durée :** 20 min (autorisation binaire) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour des builds et déploiements automatisés lors d'un push de code. Requiert github_repository_url et une authentification. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger est défini sur true. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Personal Access Token GitHub utilisé pour authentifier Cloud Build. Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token pour les dépôts d'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. Contrôle les branches, les chemins de fichiers et les variables de substitution. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Cloud Deploy géré avec des étapes de promotion. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et se définit dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (aucune configuration externe) :

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module (groupe 0) mais **non transmis** par
`Element_CloudRun/main.tf`, donc la valeur par défaut du socle (`ALWAYS_ALLOW`) s'applique quel que soit votre
choix ; l'autorisation binaire est enregistrée sur le service mais rien n'est bloqué.

CI/CD (externe — uniquement si vous possédez un dépôt et des identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour (Update)**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre locataire (tenant) et le nom de votre application, ainsi qu'à un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Autorisation binaire vérifiée sur `App_CloudRun` ; le pipeline GitHub relève d'une configuration externe et ne fait pas partie de cet enregistrement.*

Element est déjà compilé à partir d'un Dockerfile (le wrapper et son script de point d'entrée dans la
configuration d'Element), de sorte qu'un dépôt contenant ces deux fichiers suffit pour que le déclencheur le compile.

#### Pour aller plus loin {#explore-further-5}

- **Règle de garde (Guard rail).** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : l'opération échoue au plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attesteur de la politique, y compris lors des retours arrière.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service et ses propres jobs. Chaque service d'étape reçoit les mêmes valeurs `HOMESERVER_*` à moins de les modifier ; pointez délibérément les étapes vers des serveurs d'accueil (homeservers) différents. *Non testé sur Element.*
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont retirés. L'attesteur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** constater que les scripts SQL personnalisés n'ont aucune cible d'exécution sur Element, observer le refus par la règle de garde du bucket, et comprendre pourquoi la règle de garde de la base de données ne s'appliquerait pas.

**Vous allez :** soumettre la fonctionnalité sans bucket et observer le refus au moment du plan · découvrir le rôle des deux champs NFS renseignés dans ce groupe.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS. Non applicable à Element (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Non applicable à Element. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS pour les scripts SQL. Non applicable à Element. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur root. Non applicable à Element. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Des scripts SQL personnalisés s'exécutent contre la base de données Cloud SQL de l'application. Element n'en a pas.

Les deux champs NFS de ce groupe appartiennent au Lab 11 : `nfs_instance_name` cible une VM de serveur
NFS spécifique au lieu de découvrir automatiquement celle de Services_GCP, et `nfs_instance_base_name`
nomme une VM NFS intégrée dans un déploiement autonome. Tous deux sont transmis au socle mais ne sont
lus que lorsque `enable_nfs = true`, qu'Element laisse désactivé.

#### Étape 1 — Configurer {#step-1--configure-7}

Soumettez la fonctionnalité **sans** bucket :

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = ""
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour (Update)**. Le plan échoue : *"enable_custom_sql_scripts = true requires a non-empty
custom_sql_scripts_bucket."* Rien n'est modifié. N'allez **pas** jusqu'à fournir un bucket : la
seconde règle de garde, qui refuse le SQL personnalisé sur un module doté de `database_type = "NONE"`, lit
le champ `database_type` du formulaire, que `Element_CloudRun/main.tf` ne transmet pas — de sorte que
sur ce module, elle ne se déclencherait pas, et le résultat n'a pas été testé. `custom_sql_scripts_use_root` n'est lu que par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement indique l'échec du plan et le service continue de desservir sa révision actuelle (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → 200). *La règle de garde du bucket
fait partie de la validation du socle et est lue depuis le code.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor et CDN (Groupe 10) {#lab-10--cloud-armor--cdn-group-10}

> **Objectif :** placer Element derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web, d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui déploie l'équilibreur de charge et bascule le trafic entrant) · accéder à Element sur un nom d'hôte automatique `nip.io` · prouver que les sondes d'injection XSS et SQL sont bloquées · activer le CDN.
**Durée :** 30–45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé requiert un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. Recommandé pour protéger Element contre les abus ou les attaques DDoS. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées à contourner les restrictions réseau pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor a la valeur true (par ex. ['search.example.com']). |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15–17 nouvelles ressources (règle de sécurité, NEG, service backend, table de routage URL, IP globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Element through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # 200
curl -s "https://$LB_HOST/config.json" | python3 -m json.tool | grep base_url     # same homeserver
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles incluent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un blocage basé sur le taux, et les deux URL de sonde renvoient **403**. *Vérifié sur `Odoo_CloudRun` ; non rejoué sur Element.*

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `chat.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["chat.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès servis par le CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-7}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 jusque-là. Patientez avant de conclure que la règle ne fonctionne pas.
- Pointez votre navigateur vers le nom d'hôte de l'équilibreur de charge une fois Cloud Armor activé ; l'URL `run.app` est fermée. Cloud Armor protège uniquement les fichiers d'Element : le navigateur communique directement avec le homeserver, de sorte que le trafic de chat ne passe jamais par cet équilibreur de charge.
- Element étant constitué de fichiers statiques, le CDN lui convient bien ; mais `config.json` est généré par révision — après un changement de homeserver (Lab 3), une copie mise en cache peut servir l'ancien homeserver jusqu'à son expiration. *Non testé sur Element.*
- Le module ne définit aucune politique de cache CDN propre, les valeurs par défaut de Cloud CDN décident donc de ce qui est mis en cache. Vérifiez les en-têtes ci-dessus avant de vous fier au CDN pour Element.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ce module ne comporte aucun champ de rétention Artifact Registry sur le formulaire : `max_images_to_retain`, `delete_untagged_images` et `image_retention_days` sont des champs masqués du groupe 0 que `Element_CloudRun/main.tf` ne transmet pas.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Le retour arrière supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** comprendre pourquoi Element n'a besoin d'aucun stockage, puis ajouter malgré tout un bucket et un point de montage GCS Fuse pour les relire — le mécanisme de la plateforme, appliqué à un module qui n'en dépend pas.

**Vous allez :** confirmer que la configuration de base ne comporte aucun bucket de données ni aucun point de montage · ajouter un bucket et le monter · relire le point de montage depuis la révision.
**Durée :** 20 min · **Coût :** faible · **Prérequis / external setup :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été exercées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Détermine si le module provisionne des buckets GCS. Element est sans état et ne requiert généralement aucun stockage persistant. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner. Utilisé uniquement lorsque create_cloud_storage a la valeur true. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le conteneur. Element est sans état et ne requiert pas de NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'aide de GCS Fuse. Requiert l'environnement d'exécution gen2. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement CMEK des images de conteneur. |

**Comment Element utilise ce groupe.** Il ne l'utilise pas. Le serveur d'Element est constitué de fichiers statiques ainsi que d'un `config.json` régénéré à chaque démarrage, si bien que la configuration d'Element ne déclare aucun bucket ni aucun volume, et `create_cloud_storage` a pour valeur par défaut `false`. Le bucket de sauvegardes existe de toute façon (Lab 7). Tout ce que vous montez ici est destiné à votre propre usage — nginx ne le servira pas.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab", versioning_enabled = false },
]
gcs_volumes = [
  { name = "lab", bucket_name = "", mount_path = "/mnt/lab", readonly = true },   # bucket_name empty = derived from "lab"
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-lab` et une nouvelle révision incluant le volume. `create_cloud_storage` et `storage_buckets` ne sont pas update-safe (les buckets sont créés ou supprimés). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|mountOptions"            # gcs-$SERVICE-lab at /mnt/lab
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"    # still 200
```

*Montages GCS Fuse et création de buckets vérifiés sur `Odoo_CloudRun` ; non rejoués sur Element.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-lab" --format="value(default_kms_key)"`.
- `enable_nfs = true` monterait le partage NFS partagé sur `nfs_mount_path` (`/mnt/nfs`). Element n'en a aucune utilité. *Non testé.*

#### Points de vigilance {#watch-out-for-8}

- Supprimer une entrée de `storage_buckets` supprime ce bucket ainsi que son contenu (`force_destroy` a true comme valeur par défaut).
- Avec `create_cloud_storage = false` (la valeur par défaut), les entrées de `storage_buckets` ne sont pas créées.

#### Rétablir {#revert-9}

```hcl
storage_buckets      = []     # DELETES gs://gcs-<SERVICE>-lab
gcs_volumes          = []
create_cloud_storage = false
```

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » d'Element et le seul champ
> de base de données laissé sur le formulaire.

**Vous allez :** confirmer qu'il n'y a pas de base de données Cloud SQL ni de proxy · comprendre pourquoi le champ restant n'a aucun effet ici.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non utilisé par Element. Plage valide : 16-64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur n'a aucune étape de propagation. Définissez-la une fois, lors du premier déploiement. |

**Ce qui s'applique ici.** La configuration d'Element fixe `database_type = "NONE"` et
`enable_cloudsql_volume = false`, et le socle récupère les deux depuis la configuration de
l'application. Sans base de données, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun job de base de données, de sorte que `database_password_length` — le seul champ de base de données de ce formulaire — ne change
rien (son avertissement décrit une base de données que ce module ne possède pas). `database_type` lui-même est
un champ masqué du groupe 0 que `Element_CloudRun/main.tf` ne transmet pas ; la conséquence pour les
vérifications au moment du plan (plan-time guards) est décrite dans les labs 6, 7 et 9.

#### Étape 1 — Configurer {#step-1--configure-10}

Rien à modifier. Lisez plutôt le service.

#### Étape 2 — Appliquer {#step-2--apply-10}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                         # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

Le service transporte bien `DB_NAME` et `DB_USER` (tous deux le nom du service), `DB_PORT = "0"` et un
champ `DB_HOST` vide : le socle les injecte quel que soit le type de base de données (mesuré sur AdGuardHome_CloudRun lors d'un test précédent). Element ne les lit pas. *`database_type =
"NONE"` avec `enable_cloudsql_volume = false` est prouvé sur `App_CloudRun` ; non re-exécuté sur Element.*

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents aux côtés d'Element.

**Vous allez :** ajouter une paire enchaînée de jobs d'initialisation · ajouter un job nocturne qui monte le volume `config.json` public du client et enregistre dans les logs le homeserver qu'il nomme · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant le déploiement. Element est sans état (stateless) et ne nécessite aucun job d'initialisation. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run. (par ex. pour un réchauffement périodique du cache) |

Element n'a **aucun job d'initialisation par défaut** et la configuration d'Element n'en injecte aucun, donc
rien à réitérer. Les jobs s'exécutent en tant que Cloud Run Jobs séparés avec leur propre image ; ils ne peuvent
pas voir à l'intérieur du conteneur Element.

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
  name = "config-check", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS <your SERVICE_URL>/config.json"]    # literal URL: Cloud Run does not expand $(VAR)
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-config-check` et le déclencheur
Cloud Scheduler, et exécute les deux jobs d'initialisation dans l'ordre. Le service lui-même n'est pas modifié. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-config-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-config-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-config-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # sizes and the database file
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; le planificateur (scheduler) est `ENABLED`
avec votre expression cron ; l'exécution manuelle consigne dans les logs l'élément `config.json` d'Element, ainsi que le homeserver vers lequel il pointe. *Vérifié sur
`Odoo_CloudRun`, l'ordre des jobs et le planificateur du lab 13 ; non re-exécuté sur Element.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Chaque exécution planifiée est une requête entrante vers Element, de sorte qu'un calendrier fréquent réveille un
- service à l'échelle zéro (scale-to-zero) et ajoute un démarrage à froid (cold start) au temps d'exécution du job.

#### Points de vigilance {#watch-out-for-9}

- Les Cloud Run Jobs nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- `mount_gcs_volumes` nomme un volume de la liste des volumes GCS du service ; Element n'en a aucun
  sauf si vous en avez ajouté un dans le lab 11.

#### Rétablir {#revert-10}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes `/` d'Element, comprendre pourquoi un test de disponibilité (uptime check) n'est pas créé sur un
> service à l'échelle zéro (scale-to-zero), et ajouter votre propre alerte.

**Vous allez :** lire les sondes en direct · demander un test de disponibilité et confirmer qu'il n'est (correctement) pas
créé · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** `support_users` (lab 2) si
vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). Element démarre rapidement ; un court délai initial suffit. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). Vérifie périodiquement si le conteneur Element en cours d'exécution est sain. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité (uptime check) Cloud Monitoring qui sonde périodiquement le service Element. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte à seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Les sondes en direct proviennent de `startup_probe` et `liveness_probe`.** Le wrapper les transmet à la
configuration d'Element *et* passe ces deux mêmes valeurs aux entrées
`startup_probe_config` / `health_check_config` du socle, de sorte qu'il n'y a qu'une seule source :

- `startup_probe` — **HTTP** `GET /`, délai initial de 10 s, toutes les 10 s, jusqu'à 6 échecs.
- `liveness_probe` — **HTTP** `GET /`, délai initial de 15 s, toutes les 30 s, 3 échecs.

`/` renvoie 200 depuis nginx dès qu'il est opérationnel. Les variables nommées littéralement
`startup_probe_config` et `health_check_config` (groupe 0) ne sont pas transmises du tout, elles n'ont donc
aucun effet.

**Le test de disponibilité nécessite une instance chaude.** Le socle ne crée un test de disponibilité que lorsque le
service conserve au moins une instance (`min_instance_count >= 1`) — un test effectué sur un
service à l'échelle zéro (scale-to-zero) indique soit qu'il est hors ligne lors des démarrages à froid, soit le maintient chaud et modifie son coût.
L'élément `min_instance_count` d'Element est `0` et constitue un champ masqué du groupe 0, donc **depuis le formulaire,
`uptime_check_config` n'a aucun effet sur ce module**. Ce lab le démontre et ajoute une politique
d'alerte, qui n'en dépend pas.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "element-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Crée votre politique d'alerte (et les canaux de notification, si `support_users` est défini) ;
la révision reste inchangée et **aucun test de disponibilité** n'est créé. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path / on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # none — scale-to-zero
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~element-request-volume" \
  --format="table(displayName,enabled)"
```

*Politiques d'alerte et tests de disponibilité vérifiés sur `App_CloudRun` ; la condition `min_instance_count >= 1` est lue
depuis le code du socle (`App_CloudRun/monitoring.tf`) ; non re-exécuté sur Element.*

#### Pour aller plus loin {#explore-further-9}

- Modifiez `liveness_probe.path` en `/config.json` et appliquez : les sondes de la révision suivent ce changement
  (`/config.json` est également servi par nginx). Remettez la valeur d'origine ensuite.
- Dans un workflow Terraform autogéré, `min_instance_count = 1` fait apparaître le test de disponibilité
  lors du prochain apply — c'est ce qu'un test précédent a vérifié comme atteignant le service en tant que `minScale=1`.

#### Points de vigilance {#watch-out-for-10}

- Ne pointez pas un test de disponibilité sur `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
- qu'un test externe échouerait indéfiniment alors que le service est sain.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.
- Un Element sain ne garantit rien concernant le homeserver. Surveillez Synapse séparément.

#### Rétablir {#revert-11}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** observer l'injection par les champs Redis de variables qu'aucun client statique ne lit, ainsi que la protection au moment du plan qui les protège.

**Vous allez :** soumettre Redis sans hôte et lire l'erreur de plan · définir un hôte explicite et trouver les variables injectées sur la révision.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Active Redis pour la limitation du taux (rate limiting) et la détection de bots d'Element. Recommandé pour les déploiements publics afin de prévenir les abus. Lorsque défini sur true, configurez redis_host ou le module utilisera 127.0.0.1 par défaut. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est défini sur true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Port TCP sur lequel le serveur Redis est à l'écoute. (ex. : '6379') |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laissez vide si Redis ne nécessite pas d'authentification. Traité comme sensible. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que de variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Ce qui s'applique ici.** Contrairement à la plupart des modules sans base de données, `Element_CloudRun/main.tf` transmet les quatre champs au socle, qui injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`, ou stocke `redis_auth` en tant que secret injecté sous la forme `REDIS_AUTH`. **Le serveur nginx d'Element n'en lit aucun.** La description de `enable_redis` — « Redis for Element rate limiting and bot detection » (Redis pour la limitation du taux et la détection de bots d'Element) — a été rédigée pour une autre application ; Element ne possède pas une telle fonctionnalité, et l'affirmation selon laquelle l'hôte « utilise par défaut 127.0.0.1 » est également fausse : si `redis_host` est vide, le socle utilise l'IP du serveur NFS et refuse le plan s'il n'y en a pas.

#### Étape 1 — Configurer {#step-1--configure-13}

Soumettez d'abord Redis sans hôte, dans un projet où aucun serveur NFS n'est détectable (ou lisez simplement la garde) :

```hcl
enable_redis = true
redis_host   = ""
```

Puis la variante qui s'applique :

```hcl
enable_redis = true
redis_host   = "10.0.0.5"        # any address — nothing will connect to it
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Sans hôte et sans serveur NFS, le plan échoue avec l'erreur *"enable_redis = true with an empty redis_host requires either an explicit redis_host, enable_nfs = true, or a discoverable NFS server …"*. Avec un hôte, il s'applique et déploie une nouvelle révision (~2 minutes). Dans un projet où Services_GCP exécute sa VM NFS, la première forme s'applique également, en utilisant l'IP de cette VM.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS_(HOST|PORT|URL)"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"            # 200 — Element is unaffected
```

Attendu : `REDIS_HOST = 10.0.0.5`, `REDIS_PORT = 6379`, `REDIS_URL = redis://10.0.0.5:6379`, et Element est toujours opérationnel. *Injection Redis vérifiée sur `App_CloudRun` ; la garde d'hôte vide est lue depuis la validation du socle ; non réexécutée sur Element.*

#### Rétablir {#revert-12}

```hcl
enable_redis = false
redis_host   = ""
redis_auth   = ""
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20–30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet niché dans un dossier nécessite `organization_id` et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement lorsqu'elles sont vides. |
| `vpc_sc_dry_run` | `true` | Yes | Lorsque défini sur true, les violations VPC-SC sont journalisées mais pas bloquées. Recommandé pour le déploiement initial. |
| `organization_id` | `""` | Yes | ID de l'organisation GCP pour la règle Access Context Manager VPC-SC. Découvert automatiquement lorsqu'il est vide. |
| `enable_audit_logging` | `false` | **No** | Active les journaux d'audit Cloud (Cloud Audit Logs) détaillés pour tous les services GCP pris en charge. Augmente le volume de journaux et les coûts de stockage. |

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

**Mise à jour** (~3–5 min). Dans un projet sans organisation, ou niché dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-10}

- Element ne crée aucun secret de son propre chef. Créez-en un et lisez-le (Lab 6), puis recherchez son entrée dans l'Explorateur de journaux (Logs Explorer) — les entrées d'accès aux données n'existent que lorsque la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-11}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré afin d'éviter de bloquer l'accès aux administrateurs.

*Vérifié sur `App_CloudRun`, la journalisation d'audit et le chemin d'évitement de VPC-SC ; non réexécuté sur Element.*

#### Rétablir {#revert-13}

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

2. **Mettez à l'échelle (scale)** en modifiant les entrées des instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Element est sans état (stateless), toute action `max_instance_count` est donc sans risque (Lab 4).

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; l'image conteneur de surcouche (wrapper image) est reconstruite par Cloud Build et une nouvelle révision est déployée. Modifiez le serveur d'accueil (homeserver) de la même manière (sans reconstruction). Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"   # none unless you added some
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # your jobs only
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   curl -s "$SERVICE_URL/config.json" | python3 -m json.tool                                          # the homeserver Element uses
   ```

5. **Il n'y a rien à sauvegarder** du côté d'Element (Lab 7) ; sauvegardez plutôt le serveur d'accueil.

6. **Surveillez les quotas régionaux.** Un service actif en continu (always-on) monopolise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant d'afficher `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-config-check\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Les logs du service correspondent aux lignes d'accès et d'erreur d'nginx ainsi qu'aux logs de démarrage du point d'entrée ; un échec d'écriture 
   `config.json` y apparaîterait avant qu'nginx ne démarre.

2. **Monitoring** — ouvrez le tableau de bord Cloud Run pour le service et consultez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque le monitoring est configuré (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et consultez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journalisation (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus probables. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. Un mauvais `container_port` (qui doit être 80) ou une sonde de démarrage (startup probe) sur un chemin qu'nginx ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans logs de conteneur :** lisez le titre de la page (Lab 5) — la réponse de l'application, la page 404 de Google (absence de `run.invoker` ou chemin géré par le front-end comme `/healthz`), ou la page 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Element propose matrix.org au lieu de votre homeserver :** `homeserver_url` est vide ou la révision est antérieure à votre modification — lisez `/config.json` (Task 2). Un navigateur peut également mémoriser l'ancien serveur ; essayez une fenêtre de navigation privée.
- **La connexion échoue avec une erreur réseau ou CORS :** le homeserver est inaccessible depuis le navigateur ou rejette l'origine Element. Element ne fait que distribuer des fichiers ; dépannez le homeserver.
- **Révision rejetée mentionnant `PORT` :** une variable d'environnement nommée `PORT` a été ajoutée (Lab 6). Cloud Run la définit lui-même ; supprimez-la.
- **Paramètre du homeserver ignoré après le passage à `prebuilt` :** l'image en amont n'a pas de point d'entrée qui écrit `config.json` (Lab 4) ; revenez à `custom`.
- **Échec du job d'initialisation :** listez les exécutions et lisez les logs de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/` (Lab 14). Aucun test de disponibilité du tout : attendu — le service passe à zéro (Lab 14).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour être effectives après l'apply (Lab 10).
- **Le plan échoue sur l'IAP, la clôture (fence) ou une combinaison de fonctionnalités :** lisez le message — ces vérifications s'exécutent avant toute modification (Labs 2, 5, 10).
- **Échec du build ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le log du build en échec sous Cloud Build → Historique (History). Un tag `application_version` inexistant provoquera un échec ici.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une clôture active, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans logs lors d'un démarrage à froid (cold start) :** le quota processeur Cloud Run régional est épuisé par les services actifs en permanence ; réduisez la voilure des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD "oublie" le déploiement). Cela supprime tout ce que le module a créé — le service Cloud Run, le bucket de sauvegardes, tout bucket ajouté au Lab 11, les jobs Cloud Run et les images Artifact Registry. Element ne contient aucune donnée utilisateur, rien n'est donc perdu que le homeserver ne détient pas déjà ; supprimer Element n'affecte pas le homeserver ou ses comptes. Les ressources possédées par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser des éléments en suspens qui ne dépendent pas du module — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans conséquence |
| Lab 10 | L'enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP libère encore les réservations IP sans serveur du service — patientez 20 à 30 minutes et relancez **Delete**.

---

### Notes propres à Element pour les tâches 3 à 6 {#element-specific-notes-for-tasks-36}

- **Element ne conserve aucun état.** L'image est reconstruite à partir d'un tag épinglé et `config.json` est écrit à partir de `homeserver_url` / `homeserver_name` à chaque démarrage. Les comptes, les salons et les messages résident sur le homeserver.
- **Hébergez vous-même le homeserver de manière délibérée.** Des champs de homeserver vides signifient l'utilisation du service public matrix.org. Déployez Synapse en premier et définissez `homeserver_url` sur son `api_url` (Lab 3), ou déployez les deux ensemble via une solution qui les relie.
- **Mettez à l'échelle en toute liberté.** N'importe quelle instance peut traiter n'importe quelle requête ; `max_instance_count` et `traffic_split` sont sans danger ici. Le service passe à zéro par défaut, de sorte que la première visite après une période d'inactivité attendra un démarrage à froid.
- **Conservez `custom`.** L'image préconstruite en amont ignore les champs du homeserver (Lab 4).
- **N'ajoutez jamais `PORT`.** nginx écoute sur le port `container_port = 80` ; une variable explicite `PORT` est rejetée par Cloud Run.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais dans le formulaire ; la plateforme les définit. Nombre d'entre elles sont déclarées uniquement pour refléter le socle (foundation) : `Element_CloudRun/main.tf` et `element.tf` ne les transmettent pas, leur modification n'a donc aucun effet — ces lignes le signalent. Les alias `db_*_env_var_name` sont transmis, mais en l'absence de base de données, ils ne feraient que répéter les valeurs fictives (placeholder) `DB_*` décrites dans le Lab 12.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'UI. Ne pas modifier sauf personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'UI de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'UI de confirmation de déploiement) pour décider quels indicateurs create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés correspondent en miroir 1:1 aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; basculer vers Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | voir `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si la valeur est vraie, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie, le déploiement échoue au moment de la planification avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). **Transmis par ce wrapper — aucun effet ici.** |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP depuis des scripts shell. Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les identifiants de l'exécuteur. **Non transmis par ce wrapper — aucun effet ici.** |
| `display_name` | voir `"Element"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'UI de la plateforme et les tableaux de bord de surveillance. (ex. : 'Element') **Non transmis par ce wrapper — aucun effet ici.** |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Remplit la description du service Cloud Run. (ex. : 'Element Matrix web client') **Non transmis par ce wrapper — aucun effet ici.** |
| `container_port` | voir `80` | Oui | Port TCP sur lequel Element (nginx) écoute à l'intérieur du conteneur. Par défaut à 80. **Non transmis par ce wrapper — la configuration d'Element fixe le port à 80.** |
| `enable_cloudsql_volume` | voir `false` | Oui | Injecte un conteneur secondaire Cloud SQL Auth Proxy. Element n'utilise pas de base de données — laissez à faux. **Non transmis par ce wrapper — aucun effet ici.** |
| `max_revisions_to_retain` | voir `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). **Non transmis par ce wrapper — aucun effet ici.** |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `database_type` | voir `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Element n'utilisant pas de base de données, cette valeur doit rester 'NONE'. **Non transmis par ce wrapper — la configuration d'Element fixe `NONE` ; voir les Labs 6, 7 et 9 pour l'impact sur les vérifications au moment du plan.** |
| `max_images_to_retain` | voir `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. **Non transmis par ce wrapper — aucun effet ici.** |
| `delete_untagged_images` | voir `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 jours (valeur de Services_GCP). **Non transmis par ce wrapper — aucun effet ici.** |
| `image_retention_days` | voir `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 jours (valeur de Services_GCP). **Non transmis par ce wrapper — aucun effet ici.** |
| `additional_containers` | voir `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/boucle locale (loopback) que la communication de service à service Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (ingress) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. **Non transmis par ce wrapper — aucun effet ici.** |
| `additional_services` | voir `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous forme de `<NAME>_URL` (ou `output_env_var_name`). L'ingress par défaut est interne uniquement. **Non transmis par ce wrapper — aucun effet ici.** |
| `application_database_name` | voir `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | voir `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. **Non transmis par ce wrapper — aucun effet ici.** |
| `application_display_name` | voir `"Element"` | Oui | Nom lisible par l'homme pour l'UI de la plateforme et les tableaux de bord. **Non transmis par ce wrapper — aucun effet ici.** |
| `backup_file` | voir `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. **Non transmis par ce wrapper — aucun effet ici.** |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur / mémoire (optionnel `cpu_request`, `mem_request`). **Non transmis par ce wrapper — dimensionnez Element avec `cpu_limit` et `memory_limit` (Lab 4).** |
| `db_password_env_var_name` | voir `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (le même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | voir `false` | Oui | Identique à ci-dessus pour les plugins MySQL. **Non transmis par ce wrapper — aucun effet ici.** |
| `enable_postgres_extensions` | voir `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. **Non transmis par ce wrapper — aucun effet ici.** |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe) Cloud Run, qui vérifie périodiquement si le conteneur en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Assurez-vous que l'endpoint de vérification de santé répond rapidement et n'effectue pas d'opérations lourdes. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. **Non transmis — la sonde de vivacité provient de `liveness_probe` (Lab 14).** |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'une exécution de job d'initialisation ou de configuration de base de données se termine avant d'avorter. Limite les exécuteurs (provisioners) qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur le produit du temps de tâche du job par (max_retries + 1), plus une marge. **Non transmis par ce wrapper — aucun effet ici.** |
| `min_instance_count` | voir `0` | Oui | Instances maintenues au chaud. `0` = mise à l'échelle à zéro. Transmis à la configuration d'Element (corrigé lors d'un test précédent, le 2026-09-09) ; `1` supprime les démarrages à froid et permet la création d'un test de disponibilité (Lab 14). |
| `module_writable_secret_ids` | voir `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. **Non transmis par ce wrapper — aucun effet ici.** |
| `mysql_plugins` | voir `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) en cas d'appel depuis un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | voir `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. **Non transmis par ce wrapper — aucun effet ici.** |
| `nfs_volume_name` | voir `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. **Non transmis par ce wrapper — aucun effet ici.** |
| `postgres_extensions` | voir `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (données géospatiales), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | voir `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. **Non transmis par ce wrapper — aucun effet ici.** |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). **Non transmis par ce wrapper — aucun effet ici.** |
| `sql_instance_name` | voir `""` | **Non** | Cible une instance spécifique au lieu de la découvrir. **Non transmis par ce wrapper — aucun effet ici.** |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) Cloud Run, qui détermine quand le conteneur est prêt à recevoir du trafic après son démarrage. Cloud Run n'acheminera pas de requêtes vers l'instance tant que la sonde de démarrage n'aura pas réussi. Utilisez un period_seconds et un failure_threshold généreux pour les applications à démarrage lent. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. **Non transmis — la sonde de démarrage provient de `startup_probe` (Lab 14).** |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution d'Element avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Configuration d'Element pour pointer vers votre propre homeserver Matrix, épinglage de `application_version`, et suivi de la nouvelle image et de la nouvelle révision |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnement du CPU et de la mémoire, passage d'un barème de zéro à trois instances, bascule vers l'image préconstruite amont et observation de ses pertes, puis répartition du trafic entre les révisions |
| Lab 5 — Ingrès, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout d'une authentification Google devant Element |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation d'une variable nommée d'après un identifiant déplacée automatiquement dans Secret Manager, et constat du refus des champs de rotation par un module sans base de données |
| Lab 7 — Sauvegarde et maintenance | Constat de l'absence de données à sauvegarder pour la base de données ici, et observation de l'inactivité du paramètre de rétention |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la politique associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Observation du refus par le plan des scripts SQL personnalisés sans bucket, et explication de l'inactivité de la protection de la base de données d'Element |
| Lab 10 — Cloud Armor et CDN | Placement d'un équilibreur de charge HTTPS global, d'un WAF et d'un CDN devant Element, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Constat de l'inutilité d'un stockage pour Element, et ajout d'un bucket et d'un montage GCS Fuse malgré tout pour les relire |
| Lab 12 — Backend de base de données | Compréhension de la configuration « sans base de données » d'Element et du seul champ de base de données restant sur le formulaire |
| Lab 13 — Jobs et tâches planifiées | Ajout de vos propres jobs d'initialisation chaînés et d'un job planifié vérifiant la configuration du client |
| Lab 14 — Observabilité et santé | Lecture des sondes `/` d'Element, et ajout d'un test de disponibilité (nécessitant une instance chaude) et d'une alerte personnalisée |
| Lab 21 — Cache Redis | Observation de l'injection par les champs Redis de variables qu'un client statique ne lit jamais, et de la protection associée lors du plan |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activation d'une journalisation d'audit détaillée et tentative de mise en place d'un périmètre VPC-SC, avec vérification de sa création effective |
