---
title: "Chroma sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Chroma sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Chroma_CloudRun.md @ ce7fdd13 sha256:c3da73ae5bb9 -->

# Chroma sur Cloud Run — Guide de lab {#chroma-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Chroma_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 30 à 45 minutes, dont la majeure partie à attendre le build d'image et le premier déploiement ; chaque lab de fonctionnalité prend 5 à 45 minutes ; l'ensemble du lab de bout en bout prend environ 6 heures.

Chroma est une base de données vectorielle open source : les applications y stockent des documents et leurs embeddings dans des *collections* nommées et y exécutent des recherches de similarité via une API REST. Elle ne dispose d'aucune interface Web ni de compte utilisateur. Le module **Chroma on Cloud Run** construit une image de wrapper légère avec Cloud Build (`FROM chromadb/chroma:<application_version>`, par défaut `latest`) et l'exécute en tant que service Cloud Run écoutant sur le port **8000**, avec exactement une instance maintenue active (`min_instance_count = 1`, `max_instance_count = 1`). Chroma conserve ses données (un catalogue SQLite ainsi que les fichiers d'index vectoriel) sous **`/data`**, que le module monte à partir d'un bucket Cloud Storage, `gcs-<service>-data`, via GCS Fuse. Il n'y a **aucune base de données Cloud SQL** (`database_type = "NONE"`), aucun proxy, aucun job d'initialisation et, par défaut, aucun secret. Les éléments spécifiques à Chroma (le Dockerfile du wrapper, le port, les sondes `/api/v2/heartbeat`, le montage de bucket `/data`, l'environnement et le jeton d'authentification optionnel) proviennent de la configuration de l'application Chroma partagée (`Chroma_Common`) ; tout le reste (mise en réseau, jobs, sécurité et surveillance) provient du module socle App_CloudRun.

**Le service est interne par défaut** (`ingress_settings = "internal"`) : seuls les appelants situés au sein du VPC du projet peuvent l'atteindre, et une requête provenant de votre station de travail renvoie une erreur 404 de Google. C'est le comportement attendu pour un magasin vectoriel non authentifié, de sorte que ce guide vérifie l'état de santé en lisant la disponibilité (readiness) de la révision (sa sonde de démarrage appelle `/api/v2/heartbeat`) et, lorsqu'un lab a besoin d'appeler l'API, depuis une petite VM située à l'intérieur du VPC (tâche 2, optionnelle).

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de recherche de Chroma. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière (rollback). Deux groupes (SQL personnalisé, base de données) n'ont aucune action à réaliser car il n'y a pas de base de données, et Redis est désactivé par le module ; leurs labs expliquent pourquoi. Le groupe de sauvegarde copie le bucket de données de Chroma au lieu d'une base de données.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Chroma avec les valeurs par défaut, confirmer que sa révision est Ready et identifier toutes les ressources créées | 30–45 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter Chroma sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Barrière (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Définir le nom d'affichage et la description du service, épingler `application_version` et retracer la nouvelle image et la révision générées | 15–20 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur et la mémoire, comprendre pourquoi Chroma reste sur une seule instance, répartir le trafic entre les révisions et activer le jeton d'authentification | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Comprendre pourquoi Chroma est strictement interne, observer le module refuser l'ingress public sans jeton et choisir le mode d'egress | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en texte clair et via Secret Manager, observer la conversion automatique d'une variable au nom sensible en secret, et ajouter des étiquettes/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Découvrir ce que la sauvegarde planifiée copie en l'absence de base de données, observer l'effet du paramètre de rétention et copier vous-même le bucket de données | 15 min | Faible | Votre propre bucket |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et consulter la politique associée ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Voir le plan refuser des scripts SQL personnalisés sur un module sans base de données, et identifier le rôle des champs du serveur NFS dans ce groupe | 5 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global et un WAF devant Chroma sur un domaine nip.io ou personnalisé — avec le jeton d'authentification activé, le service devenant public | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS sous votre contrôle |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un montage GCS Fuse sans perdre `/data`, et prouver que les collections de Chroma survivent à un redémarrage | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration "sans base de données" de Chroma et voir le plan refuser la rotation ainsi que le proxy Cloud SQL | 10 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui liste les fichiers de données de Chroma | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de Chroma, comprendre pourquoi le test de disponibilité (uptime check) nécessite un point de terminaison public, et ajouter une politique d'alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Constater que les champs Redis n'ont aucun effet : le module désactive Redis pour Chroma | 5 min | Non | Aucune |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Chroma depuis la plateforme RAD, confirmer son bon état de santé sans l'exposer, et localiser chaque ressource provisionnée.
- Expliquer où résident les données de Chroma (le bucket `/data`) et quels paramètres peuvent les déplacer silencieusement.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant le service déployé, le job, le bucket, le secret ou la politique.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée** et suffisamment de quota CPU Cloud Run régional pour une instance 1 vCPU toujours active.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des lab de fonctionnalités — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE` et `SERVICE_URL` ; la tâche 2 ajoute optionnellement `ZONE` et un utilitaire `vpccurl`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les paramètres indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms des variables.
- **Mise à jour sans risque vs avec risque.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs lab vous demandent de soumettre intentionnellement une combinaison non valide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de sécurité qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; veillez donc à répéter vos propres saisies précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply réussi indique seulement que Terraform s'est terminé. Chaque étape *Verify* lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[appendice](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Chroma (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image du conteneur avec Cloud Build (`FROM chromadb/chroma:latest` avec le paramètre par défaut `application_version`), crée le bucket de données et démarre le service. Il n'y a pas de base de données, pas de job d'initialisation et pas de secret. Les premiers déploiements prennent généralement **15 à 30 minutes**, la majeure partie de ce temps étant consacrée à la construction de l'image.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~chroma" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

La ligne de base avec les valeurs par défaut : 1 vCPU / 1 Gio (provenant de `cpu_limit` / `memory_limit`), processeur basé sur les requêtes (`cpu_always_allocated = false`), exactement une instance (`min = max = 1`), gen2, trafic entrant `internal`, trafic sortant `PRIVATE_RANGES_ONLY`, pas de base de données (`database_type = "NONE"`, `enable_cloudsql_volume = false`), pas de NFS, Redis désactivé de force, jeton d'authentification désactivé, et deux buckets : `gcs-$SERVICE-data` (ajouté par la configuration de Chroma et monté à `/data`) et `gcs-$SERVICE-backups` (toujours créé par le socle ; la sauvegarde nocturne des fichiers copie le bucket de données dedans, lab 7).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'identifiant du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex., prod, dev, t1) — la limite supérieure est imposée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne parvient pas à déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que la révision est prête (Ready). Sa sonde de démarrage (startup probe) est une requête HTTP `GET /api/v2/heartbeat` sur le port 8000, ce qui signifie qu'une révision prête implique que Chroma a lui-même répondu :

   ```bash
   ready() {
     gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
       --format="value(status.latestCreatedRevisionName,status.latestReadyRevisionName,status.conditions[0].type,status.conditions[0].status)"
   }
   ready     # expect the same revision name twice, then: Ready  True
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
     | grep -E "ingress:|path: /api/v2/heartbeat|containerPort"
   ```

   Attendez-vous à `run.googleapis.com/ingress: internal`, les deux sondes sur `/api/v2/heartbeat` et `containerPort: 8000`. *Voici comment la ligne de base a été évaluée : `Ready=True` derrière le trafic entrant interne.*

2. Observez le trafic entrant interne vous refuser l'accès — c'est le comportement attendu :

   ```bash
   curl -s "$SERVICE_URL/api/v2/heartbeat" | grep -o "<title>[^<]*</title>"
   ```

   La requête n'atteint jamais Chroma ; le frontal de Google répond avec une page 404. Ne « corrigez » **pas** cela en définissant `ingress_settings = "all"` — cela publierait un magasin de vecteurs non authentifié, et le module le refuse au moment du plan à moins que le jeton d'authentification ne soit activé (lab 5).

3. Vérifiez les paramètres de configuration fournis au démarrage à Chroma :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; c=s['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'].startswith(('CHROMA','ANONYMIZED'))}); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); \
   print([(v['name'], v.get('csi', {}).get('volumeAttributes', {}).get('bucketName')) for v in s.get('volumes', [])])"
   ```

   Attendu : `ANONYMIZED_TELEMETRY = false`, `CHROMA_SERVER_HTTP_PORT = 8000`, et un volume monté à `/data` dont le bucket est `gcs-$SERVICE-data`. Le socle injecte également les espaces réservés `DB_*` et `CLOUDRUN_SERVICE_URL` dans chaque service ; Chroma ne les lit pas.

4. Observez l'emplacement d'écriture de Chroma. Le bucket *est* le répertoire `/data` :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-data/" | head -20
   ```

   Après le premier démarrage, vous devriez voir le catalogue SQLite de Chroma (`chroma.sqlite3`) et, dès qu'une collection contient des vecteurs, un répertoire par segment de collection.

5. **Facultatif — appeler l'API depuis l'intérieur du VPC.** Toutes les étapes ultérieures nécessitant l'API utilisent cet utilitaire. Il nécessite l'accès Google privé sur le sous-réseau (afin qu'une VM sans adresse externe puisse atteindre `run.app`) et une règle de pare-feu qui autorise la plage de transfert TCP d'IAP (`35.235.240.0/20`, port 22). *Ne fait pas partie des enregistrements de test ; les commandes découlent de la mise en réseau du module et n'ont pas été exécutées sur Chroma.*

   ```bash
   gcloud compute networks subnets list --project="$PROJECT" --filter="region:$REGION" \
     --format="table(name,network.basename(),ipCidrRange,privateIpGoogleAccess)"
   export ZONE="$REGION-b"; SUBNET="<subnet-name-from-the-list>"
   gcloud compute instances create chroma-lab-client --project="$PROJECT" --zone="$ZONE" \
     --subnet="$SUBNET" --no-address --machine-type=e2-micro \
     --image-family=debian-12 --image-project=debian-cloud
   vpccurl() { gcloud compute ssh chroma-lab-client --project="$PROJECT" --zone="$ZONE" \
     --tunnel-through-iap --command="curl -s $*"; }
   vpccurl "$SERVICE_URL/api/v2/heartbeat"
   ```

   Un Chroma opérationnel répond avec un petit signal de battement de cœur JSON (une valeur `nanosecond heartbeat`). Supprimez la VM lorsque vous avez terminé les lab (tâche 6).

Il n'y a rien à quoi se connecter : Chroma n'a pas de comptes. Les clients — votre application, ou les bibliothèques clientes Python et JavaScript de Chroma — se connectent à `$SERVICE_URL` en HTTPS depuis l'intérieur du VPC.

Ce que la ligne de base a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export
gcloud secrets list --project="$PROJECT" --filter="name~chroma" --format="value(name.basename())"                              # none
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                               # data, backups
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Chroma sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière IAM optionnelle (IAM-deny) et pourquoi elle nécessite un accès au niveau de l'organisation.
**Temps :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le propriétaire d'un projet (Owner) ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et traits d'union) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement le réseau, les rôles de client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application. Il ne peut donc pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Le changement de compte sur un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder. Le compte partagé par le locataire perd ainsi son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur doit disposer de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes pouvant toujours accéder aux ressources isolées de cette application lorsque fence_enabled est actif : quiconque effectue le déploiement et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                       # alerts + project access
resource_labels              = { environment = "lab", team = "search" } # lowercase keys/values
dedicated_service_account_id = "chroma-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et à la création du compte dédié (lors de sa première utilisation), à des canaux de notification et des politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: chroma-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~chroma-lab-sa@" --format="value(bindings.role)"

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Chroma still starts under the new identity: the new revision is Ready, so it could mount /data
ready
```

Le nouveau compte doit être capable de lire et d'écrire dans le bucket de données ; une révision prête (Ready) dont la liste `gs://gcs-$SERVICE-data` (Tâche 2) continue de croître au fil de vos écritures en apporte la preuve.

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dessert toutes les applications du locataire ; le compte dédié est limité à cette application.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles au niveau de l'organisation).** Avec `fence_enabled = true`, le plan sonde d'abord les autorisations de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message indiquant l'autorisation manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus (deny policy) qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` a posteriori réassigne le service et tous les jobs ; effectuez cette opération au cours d'une période creuse. Le fait de vider ce champ ramène Chroma vers le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (sa portée est limitée à l'application) ; ce n'est pas le cas du compte partagé.
- `support_users` correspond à de véritables attributions IAM sur le projet, et non pas seulement à des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant avec le compte partagé ; le compte dédié est supprimé lors de l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la description de Chroma, et suivre l'évolution d'une version jusqu'à l'obtention d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** définir un nom d'affichage et la description du service · épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · identifier le nom qui ne doit jamais changer.
**Temps :** 15 à 20 min · **Coût :** aucun · **Prérequis / configuration externe :** choisissez un tag de version de Chroma dans la liste des tags de l'image `chromadb/chroma`.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"chroma"` | **Non** | Identifiant interne du service Chroma. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre, de 1 à 20 caractères alphanumériques minuscules ou traits d'union. (ex. : 'chroma', 'chroma-prod') |
| `application_display_name` | `"Chroma Vector Database"` | Oui | Nom lisible par l'homme affiché dans l'interface utilisateur de la plateforme et dans la console Cloud Run. (ex. : 'Chroma Vector Database') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement. (ex. : 'Chroma Vector Database for AI applications') |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker de Chroma. Utilisez 'latest' pour la version la plus récente ou épinglez une version spécifique. (ex. : 'latest', '0.5.0') |

**Ce qui s'applique ici.** `application_display_name` et `description` atteignent tous deux le service : la configuration de Chroma les transmet au socle, qui écrit `description` dans le champ de description du service Cloud Run. Le paramètre `application_description` (Groupe 0), au nom similaire, **n'est pas** transmis par ce module et n'a aucun effet. `application_version` est le tag de l'image amont à partir de laquelle le wrapper est buildé `FROM` ; la valeur par défaut `latest` signifie « ce qu'était `latest` lors de la dernière exécution de Cloud Build ».

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Chroma (lab)"                          # free text, safe to change any time
description              = "Vector store for the lab's RAG pipeline" # written to the service description
application_version      = "<a-chroma-release-tag>"                # was "latest" — forces a new build + revision
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** en mode avancé. Le changement de version lance Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Le bucket de données n'est pas touché.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/chroma:<your tag> (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it, and the new revision
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
ready
```

La nouvelle révision est prête (Ready) sur le `/data` existant, de sorte que les collections écrites par la version précédente sont toujours présentes (vérifiez avec l'exercice d'écriture-redémarrage-lecture du lab 11 si vous en avez créé).

#### Pour aller plus loin {#explore-further-1}

- Avec `application_version = "latest"`, réappliquez après une nouvelle version amont : le tag est réutilisé, lisez donc le **condensé (digest)** de l'image à partir de la révision pour savoir ce qui s'exécute (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans le nom de chaque ressource, y compris le bucket de données ; une modification crée un tout nouveau service doté d'un `gs://gcs-<new-service>-data` **vide** et détruit l'ancien bucket avec ses collections.
- Ne passez pas à une version de Chroma **plus ancienne** que celle qui a écrit `/data` : Chroma met à niveau son format sur disque de manière unilatérale (vers l'avant), et le module ne peut pas effectuer de retour arrière (rollback) sur les données. Copiez d'abord le bucket (Lab 7).

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Chroma Vector Database"` et la valeur par défaut `description`.
Conservez le `application_version` épinglé (revenir à `latest` déclenche un nouveau build), ou rétablissez-le si vous préférez.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Chroma, comprendre pourquoi il s'exécute avec exactement une instance, déployer en toute sécurité avec une répartition du trafic et activer le jeton d'authentification optionnel.

**Vous allez :** augmenter le CPU/la mémoire · tester le CPU toujours alloué · taguer et répartir le trafic entre révisions · activer le jeton d'authentification et vérifier ce qu'il apporte · voir quels champs d'exécution sont dynamiques.
**Durée :** 30–40 min · **Coût :** oui — la valeur par défaut maintient déjà une instance active ; avec `cpu_always_allocated = true`, cela facture un vCPU complet 24h/24 · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_auth_token` | `false` | **Non** | Génère un jeton d'authentification aléatoire et le stocke dans Secret Manager. Lorsqu'il est activé, un petit proxy dans le conteneur ne laisse passer une requête que si elle transporte le jeton (Authorization: Bearer \<token> ou X-Chroma-Token) ; Chroma 1.x ne vérifie aucun jeton lui-même. L'adresse de battement de cœur (heartbeat) reste ouverte pour les sondes de santé. Recommandé pour tout déploiement accessible en dehors du VPC du service. |
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Chroma. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (par ex., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Chroma charge les index d'embedding en mémoire ; dimensionnez cette valeur en fonction de vos collections. (par ex., '1Gi', '4Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité. Définissez sur 1 ou plus pour éviter les démarrages à froid (cold starts). (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. Pour une instance unique de Chroma, maintenez à 1 pour la cohérence des données. (par ex., 1) |
| `container_port` | `8000` | Oui | Port TCP sur lequel le conteneur Chroma écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. Par défaut à 8000 (API REST Chroma). (par ex., 8000) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour les montages NFS et GCS Fuse. |
| `cpu_always_allocated` | `false` | Oui | Lorsque défini sur true (par défaut), le conteneur Cloud Run se voit allouer du CPU à tout moment. Définissez sur false pour les charges de travail sensibles aux coûts où la limitation (throttling) du CPU entre les requêtes est acceptable. Pour Chroma avec min_instance_count ≥ 1, garder cette valeur à true garantit que l'indexation en arrière-plan n'est pas interrompue. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une seule requête avant de renvoyer un délai d'attente 504. Plage valide : 0–3600. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy. Chroma n'utilise pas Cloud SQL — cela doit rester à false. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource du service Cloud Run. (par ex., &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource du service Cloud Run. (par ex., &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur Chroma dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes au-delà de cette limite sont automatiquement supprimées. Définissez sur 0 pour désactiver le nettoyage (pruning). (par ex., 7) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard. (par ex., 'http1') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — Chroma n'a pas de base de données Cloud SQL. |

**Ce qui s'applique ici.** `cpu_limit` et `memory_limit` sont les champs de taille dynamiques : la configuration de Chroma les utilise car le Groupe 0 masqué `container_resources` n'est pas transmis par ce module (de sorte que sa propre valeur par défaut `1000m`/`512Mi` n'a aucun effet). `container_port` doit rester `8000`, le port sur lequel Chroma est invité à écouter (`CHROMA_SERVER_HTTP_PORT`). `enable_cloudsql_volume` doit rester `false` (Lab 12). Deux champs spécifiques au module :

- **`enable_auth_token`** (non modifiable sans recréer) génère un jeton de 32 caractères dans Secret Manager (`secret-<tenant><hash>-chroma-auth-token`), l'injecte en tant que `CHROMA_SERVER_AUTHN_CREDENTIALS` et définit `CHROMA_SERVER_AUTHN_PROVIDER` comme fournisseur de jetons de Chroma. C'est le seul moyen par lequel le module vous permet de définir `ingress_settings = "all"` (Lab 5). **Il n'a pas été mesuré sur une quelconque exécution si la version de Chroma que vous déployez respecte ces deux variables** — confirmez qu'un appel non authentifié est refusé avant de vous y fier.
- **`max_revisions_to_retain`** (par défaut 7) nettoie les révisions plus anciennes après chaque apply **réussi**. Définissez sur 0 pour les conserver toutes.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit               = "2000m"   # 2 vCPU: faster index builds and queries
memory_limit            = "4Gi"     # Chroma keeps the HNSW index for each collection in memory
cpu_always_allocated    = true      # CPU between requests; see "Explore further"
min_instance_count      = 1
max_instance_count      = 1         # one writer for the SQLite catalogue on /data
timeout_seconds         = 600       # large batch upserts
enable_auth_token       = true
max_revisions_to_retain = 3
service_labels          = { tier = "vector-db" }
service_annotations     = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous au secret du jeton et à sa version, à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. Le jeton d'authentification est *uniquement du code*.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"

# The token secret and the two variables it adds
gcloud secrets list --project="$PROJECT" --filter="name~chroma-auth-token" --format="value(name.basename())"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 CHROMA_SERVER_AUTHN

# Revisions kept after pruning
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.name)" | wc -l
ready
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'`, `timeoutSeconds: 600`, votre étiquette et votre annotation ; un secret `…-chroma-auth-token` ; `CHROMA_SERVER_AUTHN_CREDENTIALS` en tant que référence de secret et `CHROMA_SERVER_AUTHN_PROVIDER` en texte clair ; au maximum 3 révisions.

Si vous avez créé la machine virtuelle de la Tâche 2, vérifiez que le jeton est appliqué (*non mesuré sur Chroma*) :

```bash
TOKEN=$(gcloud secrets versions access latest --project="$PROJECT" \
  --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~chroma-auth-token" --format="value(name.basename())" --limit=1)")
vpccurl -o /dev/null -w "%{http_code}" "$SERVICE_URL/api/v2/collections"                       # expect a refusal (401/403)
vpccurl -H "'Authorization: Bearer $TOKEN'" "$SERVICE_URL/api/v2/heartbeat"                    # expect the heartbeat
```

Si l'appel non authentifié n'est **pas** refusé, la version que vous avez déployée ignore ces variables : gardez l'accès (ingress) interne et considérez le jeton comme absent.

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canary.** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur la précédente, avec un tag stable pour chacune :

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`.
  Les entrées dont la somme n'est pas égale à 100, ou une entrée de révision sans `revision`, font échouer le plan. Notez que deux révisions en service signifient deux processus Chroma sur le même `/data` — cela convient pour les lectures, et c'est la raison pour laquelle il faut maintenir toute répartition courte.
- **CPU basé sur les requêtes ou toujours alloué.** Le texte du formulaire pour `cpu_always_allocated` indique que `true` est la valeur par défaut ; la valeur par défaut réelle est `false`. Avec `false`, le CPU est limité entre les requêtes, de sorte que tout travail effectué par Chroma après l'envoi d'une réponse s'exécute lentement. Aucun des deux paramètre n'a été mesuré sur Chroma ; comparez la latence des requêtes pour chacun si cela vous importe.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` : le plan échoue sur la propre vérification du module (*le minimum ne doit pas dépasser le maximum*).

#### Points de vigilance {#watch-out-for-2}

- **Conservez `max_instance_count = 1`.** Une deuxième instance est un deuxième processus Chroma écrivant le même catalogue SQLite sur GCS Fuse, qui ne dispose d'aucun verrouillage de fichier partagé. La référence (baseline) a prouvé que les données survivent à un *remplacement*, pas à des écritures concurrentes.
- `container_port` doit rester à 8000 ; le port sur lequel Chroma écoute est fixe dans sa configuration.
- `memory_limit` doit contenir l'index de chaque collection chargée ; un redémarrage pour cause de mémoire insuffisante (OOM) est sans danger pour les données (elles se trouvent sur le bucket) mais supprime les requêtes en cours.
- Désactiver `enable_auth_token` supprime le secret ; les clients qui envoient toujours l'ancien jeton communiquent alors avec un serveur ouvert.

#### Rétablir {#revert-2}

```hcl
cpu_limit               = "1000m"
memory_limit            = "1Gi"
cpu_always_allocated    = false
min_instance_count      = 1
max_instance_count      = 1
timeout_seconds         = 300
enable_auth_token       = false
max_revisions_to_retain = 7
traffic_split           = []
service_labels          = {}
service_annotations     = {}
```

Le retour arrière (revert) crée une révision de plus et supprime le secret du jeton.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** comprendre pourquoi Chroma est livré en interne uniquement, voir le module refuser de le publier sans jeton et choisir la manière dont le trafic sortant quitte le VPC.

**Vous allez :** lire les paramètres d'ingress et son 404 distinct · soumettre un ingress public sans jeton et lire le refus · modifier le mode d'egress · lire (ou appliquer) IAP.
**Durée :** 15 min ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"internal"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Conservez 'internal' (par défaut) pour que seuls les services situés dans le même VPC puissent appeler l'API Chroma — la sortie chroma_url n'est pas accessible depuis l'internet public avec ce paramètre. Définissez 'all' uniquement si un accès externe est requis, et activez IAP en même temps. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918, ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. Requis lorsque ingress_settings est défini sur 'all' afin d'empêcher un accès public non authentifié à l'API Chroma. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP (par ex., ['group:engineering@example.com']). |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau primaire VPC intégré. Définissez-le sur la valeur précédemment appliquée (par ex., '10.200.0.0/24') sur les déploiements existants pour éviter le remplacement de la ressource de sous-réseau. Laissez vide pour un calcul automatique. |

**Ce qui s'applique ici.** La valeur par défaut est déjà la plus restrictive : `ingress_settings =
"internal"`. Le module Chroma ajoute sa propre vérification au moment du plan par rapport à celle du socle :
`ingress_settings = "all"` est refusé sauf si `enable_auth_token = true` (Lab 4). La vérification examine
uniquement la valeur littérale `"all"` ; elle ne couvre pas l'équilibreur de charge Cloud Armor du Lab 10.
Corrigé : sur un dépôt actuel, Cloud Armor, le CDN ou l'ingress
`internal-and-cloud-load-balancing` nécessitent également `enable_auth_token = true`.
`prereq_subnet_cidr_override` est lu uniquement lorsque le module crée son propre réseau intégré (un
projet sans Services_GCP) ; sur un déploiement normal, cela ne change rien.

#### Étape 1 — Configurer {#step-1--configure-3}

Tout d'abord, soumettez la combinaison non sécurisée et lisez le refus :

```hcl
ingress_settings  = "all"
enable_auth_token = false       # Group 4
```

Appliquez ensuite la modification réelle :

```hcl
ingress_settings   = "internal"
vpc_egress_setting = "ALL_TRAFFIC"     # every outbound call goes through the VPC and Cloud NAT
```

#### Étape 2 — Appliquer {#step-2--apply-3}

La première soumission échoue lors du plan avec l'erreur *"Setting ingress_settings = 'all' (public internet access) without enable_auth_token = true exposes the Chroma REST API without authentication…"* et rien ne change. La seconde est une mise sur place avec une nouvelle révision, prenant environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. La vérification d'ingress de Chroma est *uniquement du code*.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "run.googleapis.com/ingress:|vpc-access-egress|network-interfaces"
curl -s "$SERVICE_URL/api/v2/heartbeat" | grep -o "<title>[^<]*</title>"     # the ingress 404, from your workstation
ready
```

Attendu : ingress `internal`, egress `all-traffic`, l'interface réseau VPC, une page 404 provenant
du frontal, et une révision prête (Ready). Depuis la VM de la tâche 2, `vpccurl "$SERVICE_URL/api/v2/heartbeat"`
renvoie toujours le signal de vie (heartbeat).

#### Explorer plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement). IAP protège l'URL `run.app`, que l'ingress interne
  ferme déjà à Internet, il n'apporte donc un complément qu'en association avec l'ingress public — et sur
  ce module, l'ingress public nécessite également le jeton :

  ```hcl
  ingress_settings      = "all"
  enable_auth_token     = true
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un appel non authentifié à `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v2/heartbeat"`
  renvoie **403**, et `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"`
  indique l'agent de service IAP comme invoqueur et aucun `allUsers`. Les clients programmatiques ont alors besoin d'un jeton d'identité IAP en plus du jeton Chroma.
- **Règles de protection, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne change.

#### À surveiller {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission d'invoqueur manquante ; une erreur JSON de Chroma =
  chemin d'API incorrect.
- Une application appelant Chroma depuis **Cloud Run** n'est considérée comme interne que si son propre egress
  envoie le trafic `run.app` via le VPC (`ALL_TRAFFIC`). Avec `PRIVATE_RANGES_ONLY` sur
  l'appelant, ses requêtes sortent par le chemin public et reçoivent la même erreur 404 que votre poste de travail.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec l'élément `enable_cdn` du Lab 10.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "internal"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_auth_token     = false
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver IAP restaure la liaison d'invoqueur par défaut.

---

### Lab 6 — Variables d'environnement et secrets (Group 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** fournir la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion en secret d'une variable en clair portant un nom d'identifiant · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run (par ex., &#123; CHROMA_LOG_CONFIG_FILE = "/chroma/log_config.yml" &#125;). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet à la réplication globale de Secret Manager de se terminer. Plage valide : 0 à 300 (par ex., 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets gérés par Secret Manager (par ex., '2592000s' pour 30 jours). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les stratégies d'organisation restreignant l'emplacement) :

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Explorer plus loin {#explore-further-4}

- Référencer un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lire l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifier `secret_rotation_period` en `"604800s"` (7 jours) et vérifier le secret `LAB_PASSWORD` créé par le module à l'aide de `gcloud secrets describe <that-secret> --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au moment du plan.
- Nommer une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### À surveiller {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification. Chroma n'ayant pas de base de données, `enable_auto_password_rotation` est refusé (Lab 12) et aucune rotation n'est effectuée.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis faites un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---


### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** découvrir ce que la sauvegarde planifiée du socle copie sur un module sans base de données, et ce qui protège réellement les données de Chroma.

**Vous allez :** trouver le job de sauvegarde des fichiers et sa planification · voir le rôle de `backup_retention_days` ici · comprendre l'effet d'un import ici · copier vous-même le bucket de données.
**Durée :** 15 min · **Coût :** faible (copie de bucket) · **Prérequis / configuration externe :** un bucket qui vous appartient pour y effectuer la copie (ou création d'un bucket, illustrée).

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de rétention des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de sauvegarde unique lors du déploiement. Configurez backup_source et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive. (ex. : 'gcs') |
| `backup_uri` | `""` | **Non** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde. (ex. : 'tar') |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL et ne crée donc aucun job `db-export`. Étant donné que ce site dispose de son propre bucket, il crée à la place le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à `backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-data` vers `files/data/` dans le bucket de sauvegardes `gcs-$SERVICE-backups` ; un site sans dossier sur le disque partagé n'obtient aucune archive `backups/backup-<time>.tar.gz`, seule cette copie est réalisée. Les fichiers sont copiés tels quels ; contrairement au disque partagé, les fichiers SQLite ne sont pas vérifiés. `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site ne comportant que des buckets n'en a aucune ; la copie active dans `files/` n'est jamais purgée. `enable_backup_import = true` n'est plus refusé au moment du plan ; la fin de l'étape 3 indique son rôle ici. Les autres champs d'import (`backup_source`, `backup_file`, `backup_format`) ne sont lus que lors d'un import, et `backup_uri` n'est pas du tout transmis par ce module — le texte de son formulaire concernant `chroma-backup.tar` ne décrit rien de ce que fait le module.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; le service n'est pas touché. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant l'existence de la sauvegarde des fichiers, le plan refusait cette action (*"enable_backup_import = true requires database_type to be set to a valid database engine (not "NONE")."*). Désormais, la mise à jour crée le job `$SERVICE-files-import` et l'exécute. Un site sans dossier sur le disque partagé ne possède pas d'archive, ce qui permet à `backup_file` de rester en l'état : le job recopie chaque bucket depuis `files/<bucket>/` dans le bucket de sauvegardes du site, et ce uniquement si aucun des buckets du site ne contient déjà de fichier. Sur ce site en cours d'exécution, dont le bucket contient des fichiers, il s'interrompt avec l'erreur *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has been changed."* (ou, tant qu'aucune sauvegarde n'a été exécutée, avec *"… holds no copy of a bucket of this site, so there is nothing to restore."*) et la mise à jour échoue. Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` de l'ancien bucket de sauvegardes du site vers le nouveau (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec `deploy_application = true` et `enable_backup_import = true` ; consultez la section *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu depuis le code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur Chroma. La configuration "sans base de données" est validée sur `App_CloudRun`.*

**Protection des données de Chroma.** Tout ce que stocke Chroma se trouve dans `gs://gcs-$SERVICE-data`, ce qui fait d'une copie de ce bucket une sauvegarde :

```bash
gcloud storage buckets create "gs://<your-backup-bucket>" --project="$PROJECT" --location="$REGION"   # once
gcloud storage cp -r "gs://gcs-$SERVICE-data/*" "gs://<your-backup-bucket>/chroma-$(date +%F)/"
```

Effectuez la copie lorsqu'aucune écriture n'est en cours sur Chroma : une copie réalisée pendant un upsert par lots peut capturer le catalogue SQLite et les fichiers d'index à des moments différents. Pour restaurer, recopiez les fichiers dans un bucket de données vide avant que le service n'y démarre. *Code uniquement — non exécuté sur un module.* Le lab 11 montre comment activer également le versionnage d'objets pour le bucket de données.

#### Points de vigilance {#watch-out-for-5}

- Le bucket de données — et non le bucket de sauvegardes — est celui qui contient vos collections, et il est supprimé lors du déploiement (`force_destroy`). Conservez votre copie dans un bucket qui n'appartient pas au module.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer la signature binaire (Binary Authorization) pour le service, observer ce qu'elle fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses services apparentés · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur les push · *(externe)* promouvoir une version à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un jeton d'accès personnel (Personal Access Token, portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Jeton d'accès personnel (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite enable_cicd_trigger = true. |
| `cicd_enable_cloud_deploy` | `false` | Oui | Détermine si le déclencheur Cloud Build CI/CD crée des versions Google Cloud Deploy (true) ou met directement à jour le service Cloud Run (false). Définissez sur true pour activer les versions Cloud Deploy depuis le pipeline CI/CD — nécessite également que enable_cloud_deploy soit à true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et se configure dans Services_GCP (binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Utilisé uniquement lorsque enable_binary_authorization est à true. |
| `additional_cloudrun_sa_roles` | `[]` | Oui | Rôles IAM supplémentaires à accorder au compte de service Cloud Run en plus de l'ensemble standard. À utiliser lorsque Chroma requiert des permissions GCP supplémentaires (ex. : 'roles/aiplatform.user' pour les embeddings Vertex AI). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe) :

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

**Mise à jour**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-5}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent lors du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa base de données et ses jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont retirés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

**`additional_cloudrun_sa_roles` sur Chroma.** Rôles de projet supplémentaires pour le compte de service d'exécution, accordés en plus de l'ensemble standard (`App_CloudRun/prerequisites.tf` et `dedicated_sa.tf`). Le serveur de Chroma n'appelle pas lui-même les API Google — les embeddings sont calculés par le client avant d'être envoyés —, de sorte que l'exemple Vertex AI du formulaire ne s'applique que si vous exécutez dans le conteneur un processus qui en a besoin. Les attributions accordées au compte **partagé** `cloudrun-sa-…` (pas de compte dédié, Lab 2) s'appliquent à toutes les applications du tenant, et la suppression (destroy) ne les révoque pas.

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus lors du plan · comprendre ce que sélectionnent les champs du serveur NFS dans ce groupe.
**Temps :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS. Ne s'applique pas à Chroma (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL. Ne s'applique pas à Chroma. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin pour les scripts SQL dans GCS. Ne s'applique pas à Chroma. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL en tant qu'utilisateur root. Ne s'applique pas à Chroma. |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée. (p. ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Chroma n'en a pas — son catalogue SQLite réside dans le bucket de données et n'est pas accessible par SQL depuis l'extérieur du conteneur.

`nfs_instance_name` et `nfs_instance_base_name` se trouvent dans ce groupe sur le formulaire mais appartiennent au partage NFS du Lab 11 : le premier cible une VM NFS existante au lieu de découvrir automatiquement celle de Services_GCP, le second nomme une VM intégrée dans un projet sans Services_GCP. Les deux ne sont lus que lorsque `enable_nfs = true` ; avec la valeur par défaut `false`, ils ne modifient rien.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` n'est lu que par ce job.

#### Étape 3 — Vérifier {#step-3--verify-7}

La dernière opération du déploiement indique l'échec du plan, et `ready` signale toujours la révision actuelle. *La protection se trouve dans la validation du socle ; « aucune base de données » est prouvé sur `App_CloudRun`.*

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Chroma derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web (WAF) sur un nom d'hôte nip.io ou personnalisé — et comprendre que cela rend l'API accessible depuis Internet.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule l'ingress) · activer d'abord le jeton d'authentification · joindre Chroma sur un nom d'hôte automatique `nip.io` · prouver que les sondes d'injection XSS et SQL sont bloquées.
**Temps :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (p. ex., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est true. (p. ex., ['chroma.example.com']) |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (p. ex., 7) |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. (p. ex., true) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée. Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 selon Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (p. ex., 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée. Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 selon Services_GCP. |

**À lire en premier.** L'équilibreur de charge est public. La vérification propre au module (Lab 5) refuse uniquement `ingress_settings = "all"` sans jeton ; elle ne prend pas en compte `enable_cloud_armor`, ce lab publierait donc un Chroma non authentifié si vous omettiez le jeton. Cloud Armor filtre les modèles d'attaque et le débit, pas l'identité.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_auth_token   = true                  # Group 4 — do not skip (and confirm it is enforced, Lab 4)
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = false                 # an API has nothing useful to cache
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale, certificat, proxy HTTPS, règles de transfert), au secret du jeton et à une modification de l'ingress sur le service. L'apply prend 5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes de plus.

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

# Chroma through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v2/heartbeat"                                     # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v2/heartbeat?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v2/heartbeat?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL stays closed (ingress is internal + load balancer)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v2/heartbeat"                                         # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, les règles incluent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un bannissement basé sur le débit, et les deux URL de sonde renvoient **403**. Le battement de cœur (heartbeat) est public par conception dans Chroma ; vérifiez qu'un appel de données tel que `/api/v2/collections` via l'équilibreur de charge est refusé sans le jeton.

#### Pour aller plus loin {#explore-further-6}

- **Domaine personnalisé :** créez un enregistrement `A` pour `chroma.<your-domain>` pointant vers `LB_IP`, puis définissez `application_domains = ["chroma.<your-domain>"]`. Surveillez le certificat avec `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.
- Les champs d'Artifact Registry de ce groupe (`max_images_to_retain`, `delete_untagged_images`, `image_retention_days`) ne peuvent pas élaguer le registre partagé que possède Services_GCP.

#### Points de vigilance {#watch-out-for-7}

- **Les règles du WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200 d'ici là.
- Les règles du WAF n'inspectent que partiellement les corps de requêtes. Les transferts massifs d'embeddings (upserts) sont des corps JSON que les règles préconfigurées peuvent mal interpréter ; si des écritures légitimes obtiennent 403, lisez les journaux de la politique avant d'assouplir une règle.
- Le test de disponibilité (Lab 14) devient possible une fois que l'équilibreur de charge existe ; il cible le nom d'hôte de l'équilibreur de charge.

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
enable_auth_token   = false   # only if you will not keep it
```

Le retour arrière supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit l'ingress sur `internal`. Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et des montages GCS Fuse sans perdre le montage `/data` de Chroma, et prouver que les collections de Chroma survivent à un redémarrage.

**Vous allez :** activer le versionnage pour le bucket de données · ajouter un second bucket et un montage · effectuer une opération écriture-redémarrage-lecture sur `/data`.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** la VM de la tâche 2 pour les appels d'API (facultatif — la liste des buckets suffit à afficher les fichiers) ; les deux options CMEK créent un trousseau de clés KMS et des clés.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Le bucket de données Chroma est créé automatiquement. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) monté dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par exemple, '/mnt/nfs') |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes de système de fichiers via GCS Fuse. Le bucket de données Chroma est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneur dans Artifact Registry. |

**Ce qui s'applique ici.** La configuration de Chroma ajoute pour vous le bucket `data` et son montage `/data`. `storage_buckets` est fusionné avec ce bucket par `name_suffix`, ce qui vous permet d'ajouter des buckets ou de surcharger les paramètres de `data`. `gcs_volumes` est fusionné par `name` de la même manière : vos entrées sont ajoutées au montage `/data`, et seule une entrée nommée `data` le remplacerait, donc n'utilisez pas ce nom. `enable_nfs` monte le partage NFS partagé sur `nfs_mount_path` ; Chroma ne l'utilise pas.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data", versioning_enabled = true },    # override the module's data bucket
  { name_suffix = "imports" },                            # a new bucket for the extra mount
]
gcs_volumes = [
  # A new read-only mount; bucket_name empty = the storage_buckets entry with the same name
  { name = "imports", bucket_name = "", mount_path = "/mnt/imports", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-imports`, active le versionnage pour `data` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module. Le test écriture-redémarrage-lecture de Chroma provient de l'enregistrement de test (10/10 embeddings ont survécu à une révision forcée le 2026-09-08) ; les commandes ci-dessous n'y ont pas été exécutées.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect gcs-$SERVICE-data at /data and gcs-$SERVICE-imports at /mnt/imports (read-only)
```

**Écriture-redémarrage-lecture.** Depuis la VM de la tâche 2, créez une collection (via l'API propre de Chroma, ne fait pas partie du module), puis forcez une nouvelle révision et relisez-la :

```bash
C="$SERVICE_URL/api/v2/tenants/default_tenant/databases/default_database/collections"
gcloud compute ssh chroma-lab-client --project="$PROJECT" --zone="$ZONE" --tunnel-through-iap \
  --command="curl -s -X POST -H 'Content-Type: application/json' -d '{\"name\":\"lab\"}' $C"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
ready
vpccurl "$C"                                     # the "lab" collection is still listed
gcloud storage ls -r "gs://gcs-$SERVICE-data/" | head -20
```

(Ajoutez `-H 'Authorization: Bearer …'` si le jeton est activé. Le **Update** suivant supprime à nouveau `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets à l'aide d'une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-8}

- Ne nommez pas une entrée de `gcs_volumes` par `data` : cela remplacerait le propre montage du module, et avec un autre chemin, Chroma démarrerait sur un disque de conteneur vide.
- Supprimer `data` de `storage_buckets` après l'avoir surchargé le remet aux paramètres du module ; cela ne le supprime pas. La suppression de **toute autre** entrée supprime ce bucket et son contenu (`force_destroy` a pour valeur par défaut true).
- Ne pointez pas `enable_nfs` vers `/data` : SQLite de Chroma requiert un verrouillage de fichier qu'aucun système de fichiers réseau ne garantit entre deux rédacteurs, et la base de référence n'a mesuré que le bucket.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-imports`, remet `data` aux paramètres du module (versionnage désactivé ; les versions non actuelles existantes restent jusqu'à leur suppression). Le propre montage `/data` du module est conservé.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration "sans base de données" de Chroma et les sécurités qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données Cloud SQL ou de proxy · voir le plan refuser la rotation et le proxy · apprendre quels champs de ce groupe n'ont aucun effet sur Chroma.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Chroma n'a pas de base de données SQL ; le database_type est fixé à NONE par Chroma_Common. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Chroma n'a pas de base de données SQL. Transmis à foundation pour la compatibilité. (par exemple, 32) AVERTISSEMENT : modifier ceci sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Il régénère le mot de passe dans Terraform et écrit une nouvelle version de Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie la rotation automatisée du mot de passe de la base de données. Non applicable — Chroma n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation du mot de passe de la base de données avant de redémarrer Cloud Run. Non applicable — Chroma n'a pas de base de données SQL. (par exemple, 90) |

**Ce qui s'applique ici.** `database_type = "NONE"` est la valeur par défaut de Chroma et doit le rester : Chroma stocke tout dans `/data`. Avec cette configuration, la foundation ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe et aucun job de base de données. `database_password_length` et `rotation_propagation_delay_sec` ne modifient donc rien. La foundation écrit tout de même `DB_NAME`, `DB_USER`, `DB_PORT`, `DB_HOST` et `DB_IP` dans l'environnement de chaque service (les espaces réservés ici), et les alias `db_*_env_var_name` (Groupe 0) les copieraient sous d'autres noms ; Chroma n'en lit aucun.

#### Étape 1 — Configurer {#step-1--configure-10}

Soumettez chacune de ces commandes, une par une, et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Chacune échoue au stade du plan avec un message indiquant la base de données manquante ; rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                   # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

*`database_type = "NONE"` avec `enable_cloudsql_volume = false` est prouvé sur `App_CloudRun` ; non réexécuté sur Chroma.*

#### Points de vigilance {#watch-out-for-9}

- **Ne modifiez pas `database_type`.** Un moteur Cloud SQL créerait une base de données que Chroma ne lit jamais, et le plan exigerait alors les paramètres de proxy qui l'accompagnent.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrents à côté de Chroma.

**Vous allez :** ajouter une paire de jobs d'initialisation chaînés · ajouter un job planifié qui liste les fichiers de données de Chroma · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés pendant le déploiement. Chroma ne requiert aucun job d'initialisation par défaut ; fournissez des jobs uniquement pour des tâches personnalisées de chargement de données ou de migration. |
| `cron_jobs` | `[]` | Oui | Tâches récurrentes planifiées déployées en tant que jobs Cloud Run. |

Chroma n'a **pas de job d'initialisation par défaut**, il n'y a donc rien à redire. Deux points diffèrent des valeurs par défaut du socle : dans ce module, le paramètre `execute_on_apply` d'un job a pour valeur par défaut `false` (définissez-le explicitement), et un job ne peut pas atteindre l'API de Chroma à moins que son trafic ne soit compté comme interne — les jobs utilisent le paramètre `vpc_egress_setting` du service, et seuls les appels `run.app` passent par le VPC (Lab 5) via `ALL_TRAFFIC`. Un job peut cependant monter le compartiment (bucket) de données de Chroma par nom de volume.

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
  name = "data-report", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /data && ls -la /data"]   # read only — never write here
  mount_gcs_volumes = ["data"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-data-report` ainsi que le déclencheur (trigger) du planificateur, et exécute les deux jobs d'initialisation dans l'ordre. Le service lui-même n'est pas modifié. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-data-report-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-data-report-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-data-report\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"          # the size and the file list of /data
```

Résultat attendu : les deux jobs d'initialisation ont réussi, `lab-second` après `lab-first` ; le planificateur est `ENABLED` ; l'exécution manuelle journalise `chroma.sqlite3` ainsi que les répertoires de la collection. *Vérifié sur `Odoo_CloudRun` (ordonnancement des jobs du Lab 13 et planificateur) ; le montage `mount_gcs_volumes` sur un job relève uniquement du code et n'est pas réexécuté sur Chroma.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Définissez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5) et ajoutez un job exécutant `curlimages/curl:8.10.1` avec `args = ["-fsS", "<your-service-url>/api/v2/heartbeat"]` (une URL littérale — Cloud Run ne développe pas `$(VAR)`) : il peut désormais atteindre le service interne.

#### Points de vigilance {#watch-out-for-10}

- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- N'écrivez jamais dans `/data` à partir d'un job : il s'agit d'un second rédacteur sur le catalogue SQLite en direct de Chroma.
- `script_path` est résolu par rapport au répertoire du socle ; Chroma ne fournit aucun script de job.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de Chroma, voir pourquoi le test de disponibilité nécessite un point de terminaison public, et ajouter votre propre alerte.

**Vous allez :** lire et ajuster les sondes en direct · constater que le test de disponibilité est ignoré sur un service interne · ajouter une alerte sur le volume de requêtes.
**Temps :** 20 min · **Coût :** faible · **Prérequis :** `support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Cloud Run. Chroma expose /api/v2/heartbeat une fois totalement prêt. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v2/heartbeat", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Utilise /api/v2/heartbeat (point de terminaison de santé de Chroma). Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v2/heartbeat", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité. Utilise /api/v2/heartbeat (point de terminaison de santé de Chroma). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Chroma. |
| `alert_policies` | `[]` | Oui | Règles d'alerte à seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Les sondes en direct proviennent de `startup_probe` et `liveness_probe`**, que la configuration de Chroma transmet au socle avec le **chemin forcé à `/api/v2/heartbeat`** quel que soit ce que vous saisissez : vous pouvez ajuster le type et les minutages, mais pas le chemin. Valeurs par défaut : HTTP au démarrage, délai initial de 15 s, toutes les 10 s, jusqu'à 10 échecs ; vivacité HTTP, délai initial de 30 s, toutes les 30 s, 3 échecs. `startup_probe_config` et `health_check_config` sont transmis, mais le socle utilise à la place les sondes de la configuration de l'application, les modifier n'a donc aucun effet.

**Le test de disponibilité nécessite une cible publique.** Le socle ne le crée que lorsque le service maintient une instance active (`min_instance_count >= 1`, la valeur par défaut ici) **et** qu'il est accessible publiquement — `ingress_settings = "all"` ou l'équilibreur de charge Cloud Armor du Lab 10. Sur le service interne par défaut, `uptime_check_config.enabled = true` ne crée rien.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/api/v2/heartbeat", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "chroma-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v2/heartbeat"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée votre règle d'alerte et déploie une nouvelle révision pour la modification de la sonde. Avec l'entrée par défaut, aucun test de disponibilité n'est créé ; avec l'équilibreur de charge du Lab 10 en place, un test est créé par rapport au nom d'hôte de l'équilibreur de charge. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Résultat attendu : la sonde de vivacité indique `periodSeconds: 60` sur `/api/v2/heartbeat` ; aucun test de disponibilité sur le service interne (un sur `/api/v2/heartbeat` si le Lab 10 est appliqué) ; une règle `$SERVICE-chroma-request-volume`.

#### Pour aller plus loin {#explore-further-9}

- Définissez `liveness_probe.path = "/nope"` et appliquez : la révision sonde toujours `/api/v2/heartbeat` — le chemin forcé, comme démontré.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- Abaisser `min_instance_count` à 0 supprime également tout test de disponibilité : un test effectué sur un service à mise à l'échelle à zéro (scale-to-zero) le signalera soit comme arrêté pendant qu'il dort, soit le maintentera actif.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/v2/heartbeat" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v2/heartbeat"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** constater que les champs Redis de ce formulaire ne mènent à rien : le module désactive Redis
> pour Chroma.

**Ce que vous allez faire :** renseigner les champs et confirmer qu'aucune variable ni aucun secret Redis n'apparaît.
**Durée :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Mot de passe d'authentification Redis. Non applicable à Chroma. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que sous forme de variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce qui s'applique ici.** Chroma n'utilise pas Redis, et le module transmet `enable_redis = false`
au socle de manière inconditionnelle, peu importe ce que dit ce formulaire. `redis_host` et `redis_port` ne sont
pas transmis du tout. `redis_auth` est transmis, mais le socle ne le stocke comme secret que lorsque
Redis est activé. Les quatre champs sont donc inertes sur ce module.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_auth   = "lab-redis-secret"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Rien ne change sur le service ; aucun secret n'est créé.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -c REDIS            # 0
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE AND name~redis" --format="value(name)"   # none
```

*Code uniquement : `Chroma_CloudRun/main.tf` transmet `enable_redis = false`. L'injection
Redis du socle en elle-même est vérifiée sur `App_CloudRun`.*

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_auth   = ""
```

---

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer l'audit logging détaillé et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a bien été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. L'audit logging ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Active l'application des périmètres VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Yes | Lorsqu'activé (true), les violations VPC-SC sont consignées mais pas bloquées. |
| `organization_id` | `""` | Yes | ID d'organisation GCP pour la stratégie Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **No** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge. |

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

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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

- Lire un secret (`gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"` (Lab 6)) et trouver l'entrée DATA_READ correspondante dans l'Explorateur de journaux — elle n'existe qu'avec l'audit logging activé.

#### Points de vigilance {#watch-out-for-12}

- `vpc_sc_dry_run = false` lors d'une première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une IP manque dans les niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer les administrateurs hors de la console.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---


## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente qui est saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les entrées de CPU et de mémoire et en cliquant sur **Update** sur la page
   détails du déploiement — le module gère la spécification du service, de sorte qu'une modification manuelle `gcloud` serait annulée lors du
   prochain apply. Conservez exactement une instance (Lab 4).

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~chroma" --format="value(name.basename())"   # the token, if enabled
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"     # the files backup job, and yours if any
   gcloud storage du -s "gs://gcs-$SERVICE-data"                                                          # Chroma's data size
   ```

5. **Copier le bucket de données avant des modifications risquées** (changements de version, modifications de stockage) : Lab 7.

6. **Attention aux quotas régionaux.** Un service permanent mobilise le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fige le service à zéro instance de manière permanente tout en continuant d'indiquer `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'Explorateur de journaux :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation
   du CPU et de la mémoire. Le module crée des règles d'alerte sur le CPU et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité (uptime check)** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active **et** qu'il est accessible publiquement — il n'y en a aucun sur le service interne par défaut (Lab 14) ; confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Politiques (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journalisation (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée dans le conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Un `container_port` modifié empêche la révision d'être prête (Chroma écoute sur le port 8000), tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 depuis votre poste de travail :** attendu — le service est interne (Lab 5). Lisez le titre de la page : `404 Page not found` correspond à l'entrée (ingress), la page `Error 404 (Not Found)!!1` de Google indique une liaison `run.invoker` manquante ou un chemin géré par le front-end tel que `/healthz`.
- **404 depuis votre propre application sur Cloud Run :** sa sortie (egress) est `PRIVATE_RANGES_ONLY`, ses appels vers `run.app` ne sont donc pas internes. Configurez la sortie de l'appelant sur `ALL_TRAFFIC` (Lab 5).
- **Collections manquantes après une mise à jour (Update) :** vérifiez que la révision monte toujours `gcs-$SERVICE-data` sur `/data`. Une entrée `gcs_volumes` personnelle nommée `data` avec un autre chemin remplace le point de montage, et Chroma démarre sur un disque de conteneur vide (Lab 11).
- **401/403 de la part de Chroma après l'activation du jeton :** le client doit envoyer `Authorization: Bearer <token>` ; lisez le jeton à partir du secret `…-chroma-auth-token` (Lab 4).
- **Le test de disponibilité n'apparaît jamais :** attendu sur un service interne ; il nécessite une entrée publique ou l'équilibreur de charge (Lab 14).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour être effectives après l'apply (Lab 10).
- **Le plan échoue sur l'entrée (ingress), l'IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant que quoi que ce soit ne soit modifié (Labs 2, 5, 7, 9, 12).
- **Échec du build d'image ou de la mise en miroir :** consultez l'historique de Cloud Build pour voir le log du build en échec sous Cloud Build → History. Un nouveau `latest` amont peut modifier le build ; épinglez (pin) `application_version` (Lab 3).
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution (il doit pouvoir utiliser le bucket de données) et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière activée, toute identité extérieure à `fence_administrators` est refusée par conception.
- **`Quota exceeded` / 503 sans logs au démarrage à froid (cold start) :** le quota de processeurs Cloud Run régional est épuisé par les services permanents ; réduisez la voilure des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD oublie simplement le déploiement). Cela supprime tout ce que le module a créé — le service Cloud Run, le bucket de données **avec toutes les collections qu'il contient**, le bucket de sauvegardes, les secrets Secret Manager, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

Les labs fonctionnels peuvent laisser derrière eux des éléments qui n'appartiennent pas au module — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Task 2 | La machine virtuelle `chroma-lab-client` | `gcloud compute instances delete chroma-lab-client --project="$PROJECT" --zone="$ZONE"` |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Votre bucket de sauvegarde et ses copies | `gcloud storage rm -r "gs://<your-backup-bucket>"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Un rôle supplémentaire accordé au compte **partagé** `cloudrun-sa-…` | `gcloud projects remove-iam-policy-binding` |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP libère encore les réservations d'IP serverless du service — patientez 20 à 30 minutes et relancez **Delete**.

---

### Notes propres à Chroma pour les tâches 3 à 6 {#chroma-specific-notes-for-tasks-36}

- **Les données sont dans le bucket.** `gs://gcs-$SERVICE-data` contient le catalogue SQLite et les fichiers d'index ; une nouvelle révision ou une instance remplacée le remonte. Faites-en une copie avant tout changement de version ou de stockage (Lab 7) ; la suppression du déploiement le supprime.
- **Un seul rédacteur (writer).** Conservez `max_instance_count = 1` et n'écrivez jamais dans `/data` depuis autre chose. La base de référence a montré des données survivant à un remplacement, pas à deux rédacteurs simultanés.
- **Interne par conception.** L'intégrité est lue à partir de la sonde de disponibilité (readiness) de la révision ; les appels API proviennent de l'intérieur du VPC. L'ouverture du service (entrée publique ou équilibreur de charge) nécessite le jeton d'authentification, et l'effet du jeton sur la version déployée n'a pas été mesuré — vérifiez-le (Lab 4).
- **Mises à niveau.** Épinglez `application_version` et avancez uniquement ; avec `latest`, chaque nouveau build peut récupérer une nouvelle version.
- **Suppression (Tear-down).** Il n'y a pas de base de données à exporter ; la copie du bucket réalisée au Lab 7 constitue la sauvegarde.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; elles sont définies par la plateforme.

**Sur Chroma, nombre d'entre elles sont déclarées mais ne sont jamais transmises au socle, elles n'ont donc aucun effet :**
`container_image_source`, `container_image`, `container_build_config`, `container_resources`
(la taille provient de `cpu_limit`/`memory_limit`, Lab 4), `application_description` (la description du service
provient de `description`, Lab 3), `additional_services`, `additional_containers`,
`network_name`, `nfs_volume_name`, `service_url_env_var_name`, `sql_instance_name`,
`sql_instance_base_name`, `redis_host`, `redis_port`, `enable_postgres_extensions`,
`postgres_extensions`, `enable_mysql_plugins`, `mysql_plugins`, `job_execution_wait_timeout`,
`module_writable_secret_ids`, `application_database_name`, `application_database_user` et
`backup_uri`. `enable_redis` est remplacé par `false`. Les champs `db_*_env_var_name` sont
transmis mais ne font que copier les valeurs de substitution `DB_*` du socle (Lab 12).

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. (ex. : « Chroma Cloud Run: Deploy Chroma vector database on Google Cloud Run. ») |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculeurs create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés correspondent 1:1 aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux (false) pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; basculer vers Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. (ex. : 50) |
| `require_credit_purchases` | voir `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est vraie (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour permettre un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs chargés de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de **l'IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR au sein du pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas acheminer, par ex. une instance MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par ex. pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous forme de `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est strictement interne. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` (requis dans ce cas — vérification au moment du plan), ou la source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | **Non transmis sur Chroma.** La configuration de Chroma construit toujours son wrapper (`FROM chromadb/chroma:<version>`) avec Cloud Build. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnelles). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans authentification) `REDIS_URL`. En l'absence de `redis_host`, l'hôte est la VM NFS (qui exécute Redis). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données s'exécute avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins sur les durées de timeout de la tâche du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts post-installation écrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) en cas d'appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome de App_CloudRun n'a aucun effet. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatiale), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement autonome de App_CloudRun n'a aucun effet. |
| `redis_host` | `""` | Oui | Hôte Redis explicite (par ex. une IP Memorystore). Memorystore n'est jamais découvert automatiquement. |
| `redis_port` | `"6379"` | Oui | Injecté sous le nom `REDIS_PORT`. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'utiliser la découverte. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coût, et exécution de Chroma sous son propre compte de service au lieu de celui partagé par les tenants |
| Lab 3 — Identité de l'application | Configuration du nom d'affichage et de la description du service, épinglage de `application_version` et suivi de la nouvelle image et de la révision générées |
| Lab 4 — Runtime et mise à l'échelle | Dimensionnement du CPU et de la mémoire, compréhension de la raison pour laquelle Chroma reste à une seule instance, répartition du trafic entre les révisions et activation du jeton d'authentification |
| Lab 5 — Ingress, VPC et IAP | Compréhension de la raison pour laquelle Chroma est réservé au réseau interne, observation du module refusant l'ingress public sans jeton et choix du mode d'egress |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et depuis Secret Manager, observation du déplacement automatique d'une variable nommée d'après des identifiants vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Observation de ce que copie la sauvegarde planifiée lorsqu'il n'y a pas de base de données, observation du rôle du paramètre de rétention, et copie manuelle du bucket de données |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la politique associée ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Observation du plan refusant les scripts SQL personnalisés sur un module sans base de données, et de ce que sélectionnent les champs du serveur NFS dans ce groupe |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placement de Chroma derrière un équilibreur de charge HTTPS global et un WAF sur un domaine nip.io ou personnalisé — avec le jeton d'authentification activé, car le service devient public |
| Lab 11 — Cloud Storage et NFS | Ajout de buckets et d'un point de montage GCS Fuse sans perdre `/data`, et vérification que les collections de Chroma survivent à un redémarrage |
| Lab 12 — Backend de base de données | Compréhension de la configuration « sans base de données » de Chroma et observation du plan refusant la rotation et le proxy Cloud SQL |
| Lab 13 — Jobs et tâches planifiées | Ajout de vos propres jobs d'initialisation chaînés et d'un job planifié qui liste les fichiers de données de Chroma |
| Lab 14 — Observabilité et santé | Ajustement des sondes de Chroma, compréhension de la raison pour laquelle le test de disponibilité (uptime check) nécessite un point de terminaison public, et ajout d'une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Constatation que les champs Redis n'ont aucun effet : le module désactive Redis pour Chroma |
| Lab 23 — VPC Service Controls et journaux d'audit | Activation des journaux d'audit détaillés et tentative de mise en place d'un périmètre VPC-SC, avec vérification de sa création effective |
