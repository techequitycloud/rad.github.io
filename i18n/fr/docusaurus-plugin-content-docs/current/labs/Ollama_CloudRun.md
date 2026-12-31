---
title: "Ollama sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Ollama sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Ollama_CloudRun.md @ ce7fdd13 sha256:8be30b52fc4c -->

# Ollama sur Cloud Run — Guide de lab {#ollama-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Ollama_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 60 minutes, dont une grande partie d'attente pour le premier
déploiement et le téléchargement d'un modèle ; chaque lab thématique 10 à 40 minutes ; l'ensemble des labs de bout en bout environ
6 à 7 heures.

Ollama est un serveur open source qui exécute des grands modèles de langage (Llama, Mistral, Gemma, Qwen,
Phi et d'autres) et les expose via une API REST sur le port 11434 (`/api/generate`, `/api/chat`,
`/api/tags`, `/api/pull`, `/api/version`). Il ne dispose d'**aucune interface de navigation et d'aucune authentification
propre** : quiconque peut atteindre le port peut télécharger des modèles et exécuter des inférences. Le module
**Ollama on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2, processeur seul) à partir de l'image
amont `ollama/ollama`, qu'il **met en miroir** dans Artifact Registry avec le tag `application_version` (par défaut
`latest`) — il n'y a pas de build d'image. Le service est **interne par défaut**
(`ingress_settings = "internal"`), il est donc conçu pour être appelé par d'autres charges de travail du même VPC,
et non depuis Internet. Les poids des modèles résident dans un bucket Cloud Storage, `<tenant-prefix>-models`,
monté avec GCS Fuse sur `/mnt/gcs` ; le module définit `OLLAMA_MODELS=/mnt/gcs/ollama/models`,
`OLLAMA_HOST=0.0.0.0:11434` et `OLLAMA_KEEP_ALIVE=24h`. Il n'y a pas de base de données, pas de Redis (tous deux sont
désactivés dans le wrapper) et pas de secret applicatif. Lorsque vous définissez `default_model`, le module
ajoute un job `model-pull` ponctuel qui télécharge ce modèle dans le bucket pendant l'apply. C'est
un wrapper léger : les éléments spécifiques à Ollama (image, port, point de montage, environnement, sondes, le
job `model-pull` et son script) proviennent de la configuration applicative Ollama partagée, et
tout le reste — réseau, jobs, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non pas
le choix ou le prompt des modèles. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis
vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier depuis l'intérieur du
  VPC, y compris le téléchargement d'un petit modèle et l'exécution d'une inférence. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers
  les étapes configure → apply → verify → explore → revert. Deux groupes (SQL personnalisé, base de données) n'ont
  rien à traiter car il n'y a pas de base de données ; leurs labs expliquent pourquoi et montrent les protections.
  Le groupe de sauvegarde peut copier le bucket des modèles au lieu d'une base de données.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Ollama avec les valeurs par défaut, y accéder depuis l'intérieur du VPC, télécharger (pull) un petit modèle, exécuter une inférence et identifier chaque ressource créée | 40–60 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Ollama avec son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Isolation seule : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire pour le modèle servi, choisir entre une instance chaude (warm instance) et le passage à zéro (scale-to-zero), et répartir le trafic entre révisions | 30–40 min | Oui (CPU et mémoire de l'instance chaude) | Aucun |
| [Lab 5](#lab-5--ingress-iap-cloud-armor--vpc-service-controls-group-5) | 5 | Décider qui peut accéder à l'API non authentifiée : la garder interne, voir ce que `all` exposerait, placer IAP ou un équilibrage de charge en amont, et demander un périmètre VPC-SC | 30–40 min | Oui (équilibrage de charge, volume de logs) | IAP : un écran de consentement OAuth ; VPC-SC : une organisation GCP |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que le job de sauvegarde copie lorsqu'il n'y a pas de base de données, et comment protéger le bucket de modèles | 10 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization pour l'image mise en miroir et relire la politique ; comprendre ce que signifie la CI/CD pour un module sans build | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'une App |
| [Lab 9](#lab-9--initialisation-jobs--custom-sql-group-9) | 9 | Remplacer le job de téléchargement du modèle par votre propre job d'initialisation, ajouter un job planifié, et comprendre pourquoi le SQL personnalisé est refusé | 25–30 min | Faible (exécution de jobs) | Aucun |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Lire le bucket des modèles et son point de montage, prouver qu'un modèle téléchargé survit à une nouvelle révision, et comprendre pourquoi l'ajout d'un volume GCS supprime le montage des modèles | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » d'Ollama et les protections lors du plan qui garantissent sa cohérence | 10 min | Non | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire et ajuster les sondes d'Ollama, comprendre pourquoi le test de disponibilité par défaut ne peut pas exister sur un service interne, et ajouter une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 19](#lab-19--module-settings-group-19) | 19 | Télécharger un modèle pendant le apply avec `default_model`, dimensionner le délai d'expiration du job, et vérifier que le modèle a atteint le bucket | 20–40 min | Petit (stockage de bucket, exécution de job) | Aucun (le modèle se télécharge depuis le registre Ollama) |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Ollama depuis la plateforme RAD, accéder à son API strictement interne depuis l'intérieur du VPC et
  localiser chaque ressource provisionnée.
- Télécharger un modèle dans le magasin de modèles basé sur GCS et prouver qu'il survit à une nouvelle révision.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même
  au préalable — la plateforme détecte automatiquement s'il existe déjà dans le
  projet cible et, sinon, le provisionne avant ce module (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée** (billing enabled) et un quota de processeur et de mémoire Cloud Run régional pour une instance 4 vCPU / 8 GiB qui reste active (warm) (`min_instance_count = 1`).
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `python3` sur votre poste de travail (utilisé pour analyser le JSON ci-dessous).

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="ollama"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Derived names. The module names the service after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character tenant hash
# and the models bucket after the TENANT prefix (tenant_id + the same hash):
export SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.name)" | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export PREFIX="${SERVICE#${APP}}"               # e.g. demo1a2b3c4d
export MODELS_BUCKET="${PREFIX}-models"
export SERVICE_URL=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(status.url)")
echo "Service=$SERVICE  Bucket=$MODELS_BUCKET  URL=$SERVICE_URL"
```

Exécutez à nouveau le bloc après la Tâche 1, une fois le service créé.

**Accès à l'API.** Le service est strictement interne, de sorte qu'un `curl` depuis votre poste de travail génère une erreur 404 (*page d'entrée interne de Google, `404 Page not found`*). Chaque étape de vérification (Verify) qui appelle Ollama s'exécute donc via `curl` **depuis l'intérieur du VPC**, dans un job Cloud Run jetable rattaché au même sous-réseau, avec **tout** le trafic sortant routé à travers le VPC. Ce dernier point est crucial : un appelant utilisant le trafic sortant par défaut `PRIVATE_RANGES_ONLY` envoie la requête pour le nom d'hôte `run.app` via l'internet et est rejeté exactement comme depuis votre poste de travail. *Cette règle a été mesurée sur N8N_AI_CloudRun : un job sur le même réseau avec `PRIVATE_RANGES_ONLY` a obtenu 404 de la part du service Ollama interne de cette solution sur `/api/version`, tandis que le même job avec `ALL_TRAFFIC` a obtenu 200.*

```bash
# The network and subnet the service is attached to (Direct VPC egress annotation)
read NETWORK SUBNET < <(gcloud run services describe "$SERVICE" --project="$PROJECT" \
  --region="$REGION" --format=json | python3 -c 'import json,sys
a=json.load(sys.stdin)["spec"]["template"]["metadata"]["annotations"]
n=json.loads(a["run.googleapis.com/network-interfaces"])[0]; print(n["network"], n["subnetwork"])')
export NETWORK SUBNET

# Run one shell command inside the VPC and print its output
in_vpc() {
  gcloud run jobs deploy ollama-lab-client --project="$PROJECT" --region="$REGION" \
    --image=curlimages/curl:8.10.1 --network="$NETWORK" --subnet="$SUBNET" \
    --vpc-egress=all-traffic --max-retries=0 --task-timeout=1800 \
    --command=sh --args="^|^-c|$1" --quiet >/dev/null || return 1
  local EXEC; EXEC=$(gcloud run jobs execute ollama-lab-client --project="$PROJECT" \
    --region="$REGION" --wait --format="value(metadata.name)")
  sleep 20   # log delivery lag
  gcloud logging read "resource.type=\"cloud_run_job\" AND labels.\"run.googleapis.com/execution_name\"=\"$EXEC\"" \
    --project="$PROJECT" --order=asc --format="value(textPayload)"
}
```

*L'assistant `in_vpc` est propre à ce guide ; l'enregistrement de test indique seulement que la variante Cloud Run a été appelée depuis l'intérieur du VPC, sans préciser de quelle manière.* Supprimez le job assistant lorsque vous avez terminé (Tâche 6).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérifier en relisant l'objet déployé.** Un apply vert prouve seulement que Terraform est arrivé au bout. Chaque étape de *vérification* (Verify) lit le service, le job, le bucket, le secret ou la règle en direct, ou teste l'end point. Lorsque le module socle (Foundation) App_CloudRun a été testé groupe par groupe, plusieurs paramètres ont appliqué sans erreur tout en ne faisant rien ; la relecture est le seul signal fiable. Sur Ollama, chaque appel vers l'API elle-même passe par `in_vpc` (Prérequis).
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un service Cloud Run (gen2) exécutant `ollama/ollama:latest` mis en miroir dans Artifact Registry, 4 vCPU / 8 GiB, exactement une instance (`min_instance_count =
max_instance_count = 1`, de sorte qu'il ne passe jamais à zéro), processeur basé sur les requêtes (valeur par défaut du socle — ce wrapper ne déclare pas `cpu_always_allocated`), un délai d'expiration des requêtes de 3 600 secondes pour les générations longues, `ingress_settings = "internal"` et `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` ; le bucket `<tenant-prefix>-models` monté en lecture-écriture sur `/mnt/gcs` ; et **aucun modèle** (`default_model = ""`, aucun job `model-pull` n'est donc créé). Pas de base de données, pas de socket Cloud SQL, pas de Redis, pas de NFS, pas de secrets.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** (Catalogue des solutions → Modules RAD) dans la navigation supérieure de la plateforme RAD, ouvrez **Ollama (Cloud Run)** dans la liste des **Platform Modules** (Modules de la plateforme), et choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'onglet **Conversational Assistant** (Assistant conversationnel) si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (Déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** (Confirmer)). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis met en miroir l'image Ollama dans l'Artifact Registry partagé (sans build Cloud Build), crée le bucket de modèles et le service. Un premier déploiement dans un projet qui possède déjà Services_GCP prend environ **10 à 20 minutes** ; l'image est volumineuse (bien plus d'un gigaoctet), l'étape de mise en miroir est donc la plus lente.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de noms dérivés des **Prerequisites** (Prérequis) pour que `SERVICE`, `MODELS_BUCKET`, `SERVICE_URL`, `NETWORK` et `SUBNET` soient renseignés, puis listez ce qui a été créé :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.metadata.annotations,spec.template.spec.containers[0].image,spec.template.spec.containers[0].resources,spec.template.spec.volumes)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --filter="name~${PREFIX}" --format="value(name)"
   ```

   Attendez-vous à ce que le chemin de l'image dans votre Artifact Registry se termine par `…/ollama:latest` (ou son condensé/digest), un volume `gcs` pour le bucket `$MODELS_BUCKET`, un job (`$SERVICE-files-export`, le job de sauvegarde des fichiers, que rien ne démarre tant que `backup_schedule` est vide), ainsi que le bucket de modèles et les buckets propres au socle (par exemple `gcs-$SERVICE-backups`, que rien n'utilise ici).

4. Les **Sorties** (Outputs) du déploiement affichent `api_url` (l'URL du service), `ollama_api_url` (`api_url` + `/api`) et `models_bucket`. Il n'y a pas de sortie `service_url` : le module l'appelle `api_url` car il n'y a pas d'interface utilisateur de navigateur à cette adresse.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Confirmer qu'il est interne.** Depuis votre poste de travail :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/version"     # 404
   curl -s "$SERVICE_URL/api/version" | grep -o '<title>.*</title>'        # <title>404 Page not found</title>
   ```

   *L'erreur 404 externe sur ce module a été observée dans la référence de base du 2026-09-14 ; le fait que cet élément `404 Page not found` corresponde à la page d'entrée interne a été vérifié sur `App_CloudRun`, Groupe 15.*

2. **Santé et version, depuis l'intérieur du VPC.** `/` est le chemin des sondes de démarrage et de vivacité ; Ollama y répond avec le texte brut `Ollama is running` :

   ```bash
   in_vpc "curl -sS $SERVICE_URL/; echo; curl -sS $SERVICE_URL/api/version; echo; curl -sS $SERVICE_URL/api/tags"
   ```

   Attendez-vous à `Ollama is running`, `{"version":"…"}` et `{"models":[]}` — pas encore de modèle. *Les réponses `/api/version` → 200 et `/api/tags` → 200 depuis l'intérieur du VPC ont été observées dans la référence de base du 2026-09-14, où la version était la version épinglée `0.3.14` ; avec la version par défaut `latest`, vous obtenez la version actuelle.*

3. **Il n'y a pas de connexion de premier lancement (first-run sign-in).** Ollama ne comporte pas de comptes, pas de mot de passe administrateur et aucun secret dans Secret Manager. Tout ce qui peut atteindre le service peut l'utiliser — c'est pourquoi l'entrée interne constitue la limite de sécurité (Lab 5).

4. **Télécharger (pull) un petit modèle et exécuter une inférence.** Un téléchargement passe par le serveur en cours d'exécution et écrit dans `OLLAMA_MODELS`, qui se trouve sur le montage basé sur GCS :

   ```bash
   in_vpc "curl -sS $SERVICE_URL/api/pull -d '{\"model\":\"qwen2.5:0.5b\",\"stream\":false}'; echo; \
           curl -sS $SERVICE_URL/api/generate -d '{\"model\":\"qwen2.5:0.5b\",\"prompt\":\"Reply with the single word OK\",\"stream\":false}'"
   gcloud storage ls -r "gs://$MODELS_BUCKET/ollama/models/" | head
   ```

   Attendez-vous à `{"status":"success"}`, puis à un objet JSON comportant un champ `response` ainsi que les objets `"done":true`, `blobs/` et `manifests/` dans le bucket. La première génération sur une instance sans GPU (CPU-only) peut prendre plusieurs dizaines de secondes le temps que le modèle se charge. *Une véritable requête `POST /api/generate` retournant 200 avec `"done_reason":"stop"` a été observée dans la référence de base du 2026-09-14 sur la variante GKE avec le même modèle ; sur cette variante Cloud Run, l'enregistrement a vérifié l'élément `/api/tags` listant le modèle téléchargé, et non une génération.*

5. **Consultez ce que la configuration de référence a provisionné :**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "OLLAMA_"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(metadata.annotations['run.googleapis.com/ingress'])"            # internal
   gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

   Prévoir `OLLAMA_MODELS=/mnt/gcs/ollama/models`, `OLLAMA_HOST=0.0.0.0:11434`,
   `OLLAMA_KEEP_ALIVE=24h`, l'entrée `internal`, et `allUsers` contenant `roles/run.invoker` — ainsi, les
   appelants situés au sein du VPC n'ont besoin d'aucun jeton d'identité. *L'attribution de l'invoker `allUsers` sur un service sans IAP relève du comportement du socle, vérifié sur `App_CloudRun`.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource à des fins de rapport de coûts et exécuter Ollama avec son propre compte de service à moindre privilège dans un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et destinataires des alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "ai" &#125;) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "ai" }  # lowercase keys/values
dedicated_service_account_id = "ollama-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: ollama-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~ollama-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://$MODELS_BUCKET" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Ollama still serves, and can still read the models bucket, under the new identity
in_vpc "curl -sS $SERVICE_URL/api/tags"     # the model pulled in Task 2 is still listed
```

*Vérifié sur `Odoo_CloudRun`, Groupe 2 ;
non réexécuté sur Ollama.* Le bucket de modèles est l'un des buckets propres à ce module ; il fait donc partie des
ressources attribuées au compte dédié (*code uniquement sur Ollama*). Le service ne nécessite aucun secret,
il n'y a donc ici aucune attribution de lecture par secret à effectuer.

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lire la politique IAM du bucket pour consulter l'attribution par bucket :
  `gcloud storage buckets get-iam-policy "gs://$MODELS_BUCKET" --format=json | grep -B2 ollama-lab-sa`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne l'ensemble des jobs et le service ; effectuez
  cette opération lors d'une période creuse. La vider permet de rattachher à nouveau Ollama au compte partagé.
- `dedicated_service_account_id` est le paramètre recommandé par le texte de la variable elle-même pour tout ce
  qui exécute des instructions influencées par des entrées non fiables. Ollama se contente de servir des modèles, mais si
  des agents l'appellent avec des outils, isoler son identité revient peu cher.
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

> **Objectif :** modifier le nom et la description du déploiement, et suivre un changement de version jusqu'à une image nouvellement mise en miroir et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et la description du service · épingler `application_version` à une version exacte d'Ollama et observer sa mise en miroir ainsi que son déploiement · identifier quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"ollama"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et le nommage des ressources. (ex. : 'ollama', 'ollama-prod') |
| `application_display_name` | `"Ollama LLM Server"` | Oui | Nom lisible par l'homme de l'application affiché dans l'interface utilisateur de la plateforme. (ex. : 'Ollama LLM Server') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. : 'Ollama LLM inference server') |
| `application_version` | `"latest"` | Oui | Tag de l'image Docker d'Ollama. Utilisez 'latest' ou un tag épinglé tel que '0.3.12'. (ex. : 'latest') |

**Champ `description` de ce module.** Le module Ollama nomme ce champ `description`, et non pas
`application_description` comme le socle (qui est également déclaré, mais masqué dans le Groupe 0 et non
transmis). `description` est transmis à la configuration d'Ollama, puis de là au champ de
description du service Cloud Run. **`application_version` correspond au tag de l'image amont** : le module
met en miroir `ollama/ollama:<application_version>` dans Artifact Registry sous le même tag ; il ne
construit jamais d'image.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Ollama (lab)"                    # free text, safe to change any time
description              = "Ollama lab deployment"           # recorded on the Cloud Run service
application_version      = "0.3.14"                          # an exact tag from Docker Hub's ollama/ollama page
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version réexécute la mise en miroir de l'image (une étape Cloud Build
qui copie l'image, sans build Dockerfile) et crée un nouveau réplica ; les champs de nommet update le
service en place. Rien n'est détruit, et les modèles présents dans le bucket ne sont pas affectés. Prévoyez 10 à 15
minutes — la mise en miroir copie une image volumineuse.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# The revision runs the mirrored tag
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/ollama:0.3.14 (or its digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The server reports the version you asked for
in_vpc "curl -sS $SERVICE_URL/api/version"                          # {"version":"0.3.14"}
```

*Une mise en miroir de `ollama/ollama:0.3.14` sans étape de build, et `/api/version` rapportant `0.3.14`, ont
été observées dans la version de référence (baseline) du 14-09-2026. Le mécanisme de mise en miroir
(un `crane copy` de l'image amd64 dans le dépôt partagé) est vérifié sur Homepage_CloudRun
(exécution représentative du 18-11-2026).* Le modèle que vous avez extrait (pulled) lors de la tâche 2 est toujours répertorié par
`/api/tags` — il réside dans le bucket, et non dans l'image.

#### Pour aller plus loin {#explore-further-1}

- Avec `application_version = "latest"`, le tag est réutilisé ; il est donc impossible de déterminer ce qui s'exécute à partir du seul tag. Lisez plutôt le **digest** de l'image à partir du réplica (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`).
- Relancez un apply avec la *même* version : aucun nouveau réplica n'est créé.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire ne génère aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; une modification crée un service et des buckets entièrement neufs, tout en rendant orphelins ou en détruisant les anciens — y compris le bucket de modèles et l'ensemble des modèles qu'il contient.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Un tag qui n'existe pas sur Docker Hub entraîne l'échec de l'étape de mise en miroir, et le service conserve l'image précédente.
- Le bucket de modèles est nommé d'après le préfixe du **locataire** (tenant), et non d'après le nom du service. Deux déploiements Ollama dotés de `application_name` différents au sein du même locataire tenteraient tous deux de s'approprier `<tenant-prefix>-models`.
- Les versions plus récentes d'Ollama peuvent modifier le format de modèle sur disque ou l'API ; préférez épingler une version que vous avez testée plutôt que de laisser `latest` en production.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Ollama LLM Server"` ainsi que la valeur par défaut de `description`. Conservez le
tag `application_version` épinglé ou réinitialisez-le à `"latest"` (ce qui générera une mise en miroir et un réplica supplémentaires).

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner l'instance Ollama pour le modèle que vous servez, choisir entre une instance active en permanence et la mise à l'échelle à zéro (scale-to-zero), et déployer en toute sécurité grâce au fractionnement du trafic.

**Vous allez :** augmenter les ressources CPU/mémoire pour un modèle plus volumineux · tester la mise à l'échelle à zéro et observer le démarrage à froid (cold start) ·
étiqueter et fractionner le trafic entre les réplicas · découvrir quels champs d'exécution sont dynamiques dans ce wrapper.
**Temps :** 30 à 40 min · **Coût :** oui — la configuration par défaut maintient déjà une instance de 4 vCPU / 8 GiB active
24h/24 ; augmenter sa taille accroît ce coût · **Prerequisites :** un modèle extrait (tâche 2).

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez à false pour provisionner le stockage et les IAM sans déployer le conteneur. |
| `cpu_limit` | `"4000m"` | Oui | Limite de processeur par réplica de conteneur. Modèles 3B : '4000m' ; modèles 7B : '8000m'. Le maximum sur Cloud Run est '8'. (ex. : '8000m') |
| `memory_limit` | `"8Gi"` | Oui | Limite de mémoire par réplica de conteneur. Modèles 3B : '8Gi' ; modèles 7B : '16Gi'. (ex. : '16Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas. Définissez à 1 pour éviter la latence de chargement du modèle à froid lors de chaque requête. Définissez à 0 pour réaliser des économies au détriment d'un démarrage à froid de 60 à 120 s. |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas exécutés simultanément. (ex. : 1) |
| `execution_environment` | `"gen2"` | Oui | Environnement d'exécution Cloud Run. Utilisez 'gen2' pour la prise en charge de NFS et GCS Fuse. |
| `timeout_seconds` | `3600` | Oui | Durée maximale des requêtes en secondes. Augmentez cette valeur pour les requêtes d'inférence longues. Plage valide : 0 à 3600. (ex. : 3600) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP. Utilisez 'http1' pour le protocole HTTP/1.1 standard. (ex. : 'http1') |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour les déploiements canary. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image Ollama vers Artifact Registry avant le déploiement pour éviter les limites de taux de Docker Hub. Non affiché dans le formulaire : ce paramètre n'a aucun effet, le module décide si l'image est copiée. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |

**Comment le dimensionnement atteint le conteneur.** `cpu_limit` et `memory_limit` sont transmis à la
configuration d'Ollama, qui les transmet au socle en tant que limites du conteneur. Le
propre `container_resources` du socle est déclaré dans ce wrapper mais masqué dans le Groupe 0 et non
transmis, il n'a donc aucun effet. `enable_image_mirroring` est également inerte : le wrapper transmet
toujours `true`. Il n'y a pas de `cpu_always_allocated` dans ce formulaire, le processeur est donc **basé sur les requêtes** — alloué
pendant qu'une requête (une génération, un pull) est en cours et bridé entre les requêtes. Cela convient
à Ollama, dont le travail s'effectue à l'intérieur des requêtes ; `OLLAMA_KEEP_ALIVE=24h` maintient un modèle chargé en
mémoire entre celles-ci.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "8000m"    # 8 vCPU — the module's guidance for 7B models
memory_limit        = "16Gi"     # model weights must fit in memory with headroom
max_instance_count  = 1          # keep one instance; see "Watch out for"
timeout_seconds     = 3600       # long generations; the maximum Cloud Run allows
service_labels      = { tier = "inference" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Le nouveau réplica monte le
même compartiment, les modèles déjà téléchargés sont donc toujours présents. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
in_vpc "curl -sS $SERVICE_URL/api/tags"
```

Attendu : `cpu: 8000m` (ou `'8'`), `memory: 16Gi`, `minScale: '1'`, `maxScale: '1'`,
`timeoutSeconds: 3600`, votre libellé et votre annotation, ainsi que le modèle de la Tâche 2 toujours répertorié.
*Vérifié sur `App_CloudRun`, Groupe 4 ; non
réexécuté sur Ollama.*

#### Pour aller plus loin {#explore-further-2}

- **Réduction à zéro.** Définissez `min_instance_count = 0`, attendez 20 minutes sans trafic, puis chronométrez une
  génération avec `in_vpc "time curl -sS $SERVICE_URL/api/generate -d '…'"`. La première requête
  lance un réplica et charge le modèle depuis le montage GCS ; les estimations textuelles du module indiquent 60 à 120
  secondes. *Non mesuré sur ce module.*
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
  chaque tag obtient sa propre URL (`https://canary---...run.app`), interne comme la principale. Les entrées
  qui ne totalisent pas 100 %, ou une entrée REVISION sans `revision`, invalident le plan. Un déploiement canary est un bon
  moyen de tester un nouveau `application_version` avec le même stockage de modèles.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- **La mémoire doit pouvoir contenir le modèle.** Un modèle plus grand que la mémoire disponible échoue à se charger ou provoque l'arrêt et le redémarrage du
  réplica. La page de la bibliothèque d'Ollama répertorie la taille de chaque modèle ; prévoyez une marge.
  Cloud Run associe également la mémoire au processeur (8 vCPU nécessitent au moins 4 Gio ; 32 Gio constituent la limite supérieure).
- **Plus d'un réplica signifie plus d'un exemplaire de chaque modèle chargé** en mémoire, et chaque
  réplica partage un même compartiment. Les téléchargements (pulls) s'effectuent de préférence avec un seul réplica ; les téléchargements simultanés dans le
  même stockage de modèles à partir de plusieurs réplicas n'ont pas été testés.
- **La réduction à zéro supprime les modèles chargés.** Chaque démarrage à froid relit les poids via GCS Fuse.
- `execution_environment` doit rester `gen2` pour le montage GCS Fuse. La vérification gen2 au moment du plan lit
  uniquement le `gcs_volumes` que vous passez, et non le montage de modèles du module lui-même, de sorte que `gen1` n'est pas refusé au
  moment du plan (*code uniquement*).
- `container_protocol` n'a rien à gagner ici : Ollama utilise le protocole HTTP/1.1. Conservez `http1`.
- `container_port` (Groupe 0) est inerte ; le port, 11434, provient de la configuration d'Ollama.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "4000m"
memory_limit        = "8Gi"
min_instance_count  = 1
max_instance_count  = 1
timeout_seconds     = 3600
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (revert) crée une révision supplémentaire.

---

### Lab 5 — Ingress, IAP, Cloud Armor & VPC Service Controls (Groupe 5) {#lab-5--ingress-iap-cloud-armor--vpc-service-controls-group-5}

> **Objectif :** déterminer qui peut accéder à une API qui ne dispose pas de sa propre authentification, et voir
> exactement ce que chaque paramètre d'accès exposerait.

**Vous allez :** relire l'ingress interne et prouver la limite des deux côtés · voir ce que
`ingress_settings = "all"` exposerait et pourquoi rien dans ce module ne l'empêche · lire comment IAP et
l'équilibreur de charge Cloud Armor modifient les conditions d'appel d'Ollama · activer la journalisation d'audit et demander un
périmètre VPC-SC, en vérifiant s'il a réellement été créé.
**Durée :** 30–40 min · **Coût :** oui si vous activez l'équilibreur de charge (règles de transfert, IP globale,
règle Cloud Armor) ou les journaux d'audit détaillés (volume de logs) · **Prérequis / configuration externe :**
IAP nécessite un écran de consentement OAuth (une marque, qui ne peut pas être supprimée) ; VPC-SC nécessite une
**organisation** GCP, des droits Access Context Manager au niveau de l'organisation et un `admin_ip_ranges` non vide. Dans
les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"internal"` | Yes | Sources de trafic autorisées à atteindre le service Cloud Run. Conservez 'internal' (par défaut) pour que seuls les services du même VPC puissent appeler l'API Ollama ; définir 'all' expose l'endpoint d'inférence non authentifié à l'Internet public. Activez IAP en même temps que 'all' si un accès externe est requis. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Routage du trafic sortant via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' sauf si tout l'egress doit transiter par le VPC. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy pour l'authentification d'identité Google. Requis lorsque ingress_settings vaut 'all' pour empêcher un accès public non authentifié à l'API d'inférence Ollama. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs autorisés à accéder via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups ayant accès via IAP. (par ex. ['group:ai-team@example.com']) |
| `enable_vpc_sc` | `false` | Oui | Activer l'application des périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Yes | Journaliser les violations VPC-SC sans bloquer. Définissez à false pour appliquer activement. |
| `organization_id` | `""` | Yes | ID d'organisation GCP pour la règle VPC-SC Access Context Manager. |
| `enable_audit_logging` | `false` | **Non** | Activer les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |
| `admin_ip_ranges` | `[]` | Yes | Plages IP CIDR autorisées pour l'accès administratif. (par ex. ['203.0.113.0/24']) |
| `enable_cloud_armor` | `false` | **No** | Activer le WAF Cloud Armor placé derrière un équilibreur de charge HTTPS global. |
| `application_domains` | `[]` | Yes | Noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. (par ex. ['ollama.example.com']) |
| `enable_cdn` | `false` | Yes | Activer Cloud CDN sur l'équilibreur de charge HTTPS global. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin de montage du socket Cloud SQL Auth Proxy. **Inerte ici :** le wrapper intègre en dur `enable_cloudsql_volume = false`, rien n'est donc monté à ce chemin. |

**Ollama n'a pas de système de connexion.** Quiconque atteint le port 11434 peut lister, télécharger et supprimer des modèles ainsi que lancer des inférences aux frais de votre projet. Sur Cloud Run, les seuls remparts entre un appelant et l'API sont **ingress** et, optionnellement, **IAP**. Les textes des variables indiquent que IAP est « requis » avec `all`, mais **ce wrapper n'impose rien** : contrairement à Ollama_GKE, il n'y a pas de vérification au moment du plan. Ainsi, `ingress_settings = "all"` sans IAP, ou `enable_cloud_armor = true` sans IAP, publie l'API sur Internet (*code uniquement — à lire depuis le wrapper ; aucun Ollama_CloudRun `validation.tf` n'existe*).

#### Étape 1 — Configurer {#step-1--configure-3}

Conservez les paramètres d'accès tels quels et modifiez d'abord uniquement ceux présentant le moins de risques :

```hcl
ingress_settings     = "internal"            # the default — keep it
vpc_egress_setting   = "PRIVATE_RANGES_ONLY" # Ollama's own outbound; model pulls go to the internet
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true                  # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"] # VPC-SC skips when empty
# organization_id    = "<your-org-id>"       # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# 1. The boundary, from outside and from inside
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # internal
curl -s -o /dev/null -w "outside: %{http_code}\n" "$SERVICE_URL/api/tags"    # 404
in_vpc "curl -s -o /dev/null -w 'inside: %{http_code}' $SERVICE_URL/api/tags"   # inside: 200

# 2. Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# 3. Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

*Internal ingress → `404 Page not found` depuis l'extérieur a été vérifié sur `App_CloudRun`, Groupe 15, et observé sur ce module dans la référence 2026-09-14. La journalisation d'audit et le contournement de VPC-SC ont été vérifiés sur `App_CloudRun`, Groupe 18 ; non réexécutés sur Ollama.* Comparez avec les sorties du déploiement : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et le nom du périmètre est vide **bien que vous ayez défini `enable_vpc_sc = true`** — fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

#### Pour aller plus loin {#explore-further-3}

- **IAP (configuration externe).** Avec un écran de consentement en place, `ingress_settings = "all"`, `enable_iap = true` et `iap_authorized_users = ["<your-email>"]` activent l'IAP intégré de Cloud Run et **suppriment** l'attribution de rôle invoker `allUsers`. Soumettre `enable_iap = true` sans utilisateurs, ou dans un projet sans marque OAuth, échoue au plan et ne modifie rien. *Ces deux protections ont été vérifiées sur `App_CloudRun`, Groupe 16 ; IAP en soi relève d'une configuration externe et n'y a pas été activé.* La subtilité pour Ollama : ses appelants sont des programmes, pas des navigateurs. Chaque appelant — y compris ceux situés à l'intérieur du VPC — a alors besoin d'une identité autorisée et d'un jeton, de sorte qu'IAP ne convient que si vos applications clientes peuvent en présenter un.
- **Équilibreur de charge Cloud Armor.** `enable_cloud_armor = true` crée un équilibreur de charge HTTPS global doté d'une règle WAF et d'un certificat `<ip-dashed>.nip.io`, et bascule ingress sur `internal-and-cloud-load-balancing`. *Vérifié sur `App_CloudRun`, Groupe 17.* Pour Ollama, cela rend l'API **publique via l'équilibreur de charge** ; le WAF filtre les schémas d'attaque, pas les appelants. À combiner uniquement avec IAP, ou avec `admin_ip_ranges` et vos propres règles de refus. `enable_cdn = true` sans Cloud Armor échoue au plan ; le CDN n'apporte rien pour une API d'inférence.
- **Ce que ferait `all` seul.** `ingress_settings = "all"` conserve `allUsers` comme invoker, de sorte que l'URL `run.app` répond à n'importe qui sur Internet. Ne l'appliquez pas en dehors d'un projet jetable ; si vous le faites, annulez immédiatement.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine le trafic sortant propre à Ollama (y compris les téléchargements de modèles) via le VPC et son Cloud NAT. Cela ne modifie pas qui peut appeler Ollama.

#### Points de vigilance {#watch-out-for-3}

- **Les appelants ont besoin d'un egress `ALL_TRAFFIC`, pas Ollama.** Un service client dans le même projet qui conserve le paramètre par défaut `PRIVATE_RANGES_ONLY` joint le nom `run.app` via Internet et obtient l'erreur 404 d'ingress interne. Définissez `ALL_TRAFFIC` sur l'**appelant** (comme le fait `in_vpc`).
- `vpc_sc_dry_run = false` lors de sa première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- `enable_iap` et `enable_cloud_armor` ne gèrent pas les mises à jour en toute sécurité : ils remplacent les liaisons d'accès et créent ou détruisent l'équilibreur de charge.

#### Rétablir {#revert-3}

```hcl
ingress_settings     = "internal"
vpc_egress_setting   = "PRIVATE_RANGES_ONLY"
enable_iap           = false
enable_cloud_armor   = false
enable_cdn           = false
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair supplémentaires injectées dans le conteneur. OLLAMA_MODELS, OLLAMA_HOST et OLLAMA_KEEP_ALIVE sont définies automatiquement. (par ex. &#123; OLLAMA_NUM_PARALLEL = "2" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. (par ex. &#123; API_KEY = "ollama-api-key" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création du secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |
| `enable_auto_password_rotation` | `false` | Yes | Déployer la rotation automatisée des mots de passe. Non applicable pour Ollama (pas de base de données). |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service (par exemple 90). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation limitant l'emplacement) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Définissez ensuite :

```hcl
environment_variables = {
  OLLAMA_NUM_PARALLEL = "2"                  # plain Ollama setting: parallel requests per model
  LAB_PASSWORD        = "not-a-real-secret"  # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { API_KEY = "lab-api-key" }               # existing secret by NAME
service_annotations          = { "lab.example.com/owner" = "platform-team" }  # NOT run.googleapis.com/*
service_labels               = { tier = "inference" }
secret_propagation_delay     = 45
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Crée un nouveau secret pour `LAB_PASSWORD`, des attributions IAM sur les deux secrets et une nouvelle révision (~3 min).

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
# Plain vs secret-backed variables on the live revision
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "OLLAMA_|LAB_PASSWORD|API_KEY"
# expect OLLAMA_NUM_PARALLEL and the three module OLLAMA_* values plain;
# LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure. *Vérifié le `App_CloudRun`, Groupe 5 ; non re-exécuté sur Ollama.* Ollama ignore `API_KEY` et `LAB_PASSWORD` — aucun paramètre ne les lit ; ils démontrent uniquement le mécanisme. `OLLAMA_NUM_PARALLEL` est un véritable paramètre de serveur Ollama.

**Ce qu'Ollama lit.** Le module définit `OLLAMA_MODELS`, `OLLAMA_HOST` et `OLLAMA_KEEP_ALIVE` ; vos `environment_variables` sont fusionnés par-dessus, de sorte qu'une clé portant le même nom **remplace** la valeur du module. Ne surchargez pas `OLLAMA_MODELS` (les modèles atterriraient sur le disque en mémoire de l'instance et disparaîtraient) ni `OLLAMA_HOST` (le port doit rester 11434). `OLLAMA_KEEP_ALIVE` peut être modifié sans risque — par exemple `"5m"` pour décharger plus tôt les modèles inactifs.

**La rotation du mot de passe ne s'applique pas.** `enable_auto_password_rotation` fait pivoter le mot de passe d'un utilisateur Cloud SQL, et il n'y a pas de base de données : soumettre `true` fait échouer le plan avec l'erreur *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."* `rotation_propagation_delay_sec` n'est lu que par cette rotation. *La protection se trouve dans le `validation.tf` du socle ; l'absence de base de données sur Cloud Run est vérifiée sur `App_CloudRun`.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` à `"604800s"` (7 jours) et vérifiez le secret créé par le module avec `gcloud secrets describe <the LAB_PASSWORD secret> --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification ; rien n'est pivoté.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** voir ce que fait le job de sauvegarde du socle sur Ollama, qui n'a pas de base de données, et
> protéger ce qui compte — le bucket des modèles.

**Vous allez :** trouver le job de sauvegarde des fichiers et confirmer qu'il n'a pas de planification · comprendre ce qu'un import fait ici · identifier ce qui mérite d'être protégé dans un déploiement Ollama.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `""` | Yes | Expression Cron pour la sauvegarde des modèles, par exemple `0 3 * * *`. Vide (la valeur par défaut), aucune sauvegarde n'est effectuée. Les modèles peuvent être téléchargés à nouveau ; activez cette option lorsque vous créez les vôtres. |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde (par exemple 7). |
| `enable_backup_import` | `false` | **No** | Pour un nouveau site uniquement : restaure les modèles, une seule fois, à partir du dossier files/ du bucket de sauvegardes de ce déploiement. Placez d'abord la copie d'une sauvegarde précédente à cet endroit. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'import de sauvegarde. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL et ne crée donc aucun job `$SERVICE-db-export`. Puisque ce site possède son propre bucket (le bucket des modèles), il crée à la place le job `$SERVICE-files-export`, qui copie les fichiers de ce bucket dans `files/models/` du bucket de sauvegardes ; il n'y a pas d'archive `backups/backup-<time>.tar.gz`.
Rien ne lance le job : `backup_schedule` est `""` ici, il n'y a donc pas de planificateur. Définir une planification crée `$SERVICE-backup-schedule`, et chaque modèle est alors stocké deux fois. Le socle crée toujours le bucket `gcs-$SERVICE-backups`, vide jusqu'à l'exécution du job, et `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site composé uniquement de buckets n'en a aucune ; la copie en cours d'exécution dans `files/` n'est jamais purgée. `enable_backup_import
= true` n'est plus refusé au moment du plan (la fin de l'étape 3 indique son rôle ici) ; `backup_source`, `backup_file` et `backup_format` ne sont lus que lors d'un import.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde est modifié ; le service n'est pas touché. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~db-export"   # nothing
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"           # nothing (backup_schedule is "")
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution. Avant l'existence de la sauvegarde de fichiers, le plan le refusait (*"enable_backup_import = true requires database_type to be set to a valid database engine (not "NONE")."*). Désormais, la mise à jour crée le job `$SERVICE-files-import` et l'exécute. Un site sans dossier sur le disque partagé n'a pas d'archive, donc `backup_file` peut rester tel quel : le job restaure chaque bucket à partir de `files/<bucket>/` du bucket de sauvegardes du site, et ce uniquement lorsqu'aucun bucket du site ne contient de fichier. Sur ce site en cours d'exécution, dont le bucket contient des fichiers, il s'arrête avec le message *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has been changed."* (ou, tant qu'aucune sauvegarde n'a encore été exécutée, avec *"… holds no copy of a bucket of this site, so there is nothing to restore."*) et la mise à jour échoue. Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` de l'ancien bucket de sauvegardes vers le nouveau (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis effectuez la mise à jour avec `deploy_application = true` et `enable_backup_import = true` ; consultez la section *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur Ollama. L'absence de base de données sur Cloud Run est vérifiée sur `App_CloudRun`.*

**Protection d'Ollama.** Le seul état est le stockage des modèles, et chaque modèle qu'il contient peut être téléchargé à nouveau depuis le registre Ollama. Deux actions sont recommandées :

1. **Enregistrez ce que vous servez.** Conservez la liste des noms et tags de modèles (`/api/tags`) avec votre configuration, et épinglez `application_version` (Lab 3) afin qu'une reconstruction reproduise la même configuration.
2. **Copiez les modèles personnalisés.** Si vous avez créé des modèles avec `/api/create` (un Modelfile basé sur un modèle de base), ils n'existent que dans le bucket. Copiez le stockage ailleurs :

   ```bash
   gcloud storage cp -r "gs://$MODELS_BUCKET/ollama" "gs://<your-archive-bucket>/ollama-$(date +%Y%m%d)/"
   ```

   *Code uniquement.*

#### Points de vigilance {#watch-out-for-5}

- Le bucket des modèles est créé avec `force_destroy = true` : **la suppression du déploiement supprime tous les modèles qu'il contient** (tâche 6).
- Laissez `backup_schedule` vide, sauf si vous souhaitez une deuxième copie de chaque modèle : un planning démarre `$SERVICE-files-export`, ce qui copie le bucket des modèles dans le bucket de sauvegarde.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, voir ce qu'il fait et ne fait pas, et comprendre ce que signifieraient un build piloté par GitHub et un pipeline Cloud Deploy pour un module qui ne génère jamais d'image.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Activer un déclencheur (trigger) Cloud Build pour des builds automatisés lors des pushs sur GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build, alternative à github_token. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du trigger Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Basculer la CI/CD vers un pipeline Cloud Deploy géré avec des environnements de promotion. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Phases de promotion ordonnées pour le pipeline Cloud Deploy. Supprimer une phase de la liste supprime la base de données et les buckets de cette phase. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

Ce wrapper masque `binauthz_evaluation_mode` dans le Groupe 0 et ne le transmet pas, vous ne pouvez donc pas choisir le mode ici ; la politique utilise la valeur par défaut du socle.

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

*Binary Authorization et les contrôles de CI/CD ont été vérifiés sur `App_CloudRun`, Groupe 8 ; non réexécutés sur Ollama. Le chemin de condensé (digest) dont Binary Authorization a besoin pour une image **mise en miroir** n'a pas été testé sur Homepage_CloudRun (exécution représentative du 18-11-2026), où Binary Authorization était désactivé sur la plateforme de test.*

**CI/CD sur un module précompilé.** Ollama est déployé à partir de l'image amont (upstream) mise en miroir ; il n'y a pas de code source à compiler dans ce module. Un déclencheur (trigger) compile tout ce que votre dépôt contient, cela n'a donc de sens que si votre dépôt héberge un Dockerfile conçu `FROM ollama/ollama:<tag>` (par exemple pour inclure des modèles directement dans l'image). *Code uniquement sur Ollama.*

#### Pour aller plus loin {#explore-further-5}

- **Filet de sécurité.** Soumettre `enable_cicd_trigger` sans `enable_cloud_deploy = true` provoque l'échec de la phase de plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur fonctionnel, définissez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des environnements `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`). Chaque environnement est un service Ollama distinct, mais chacun monte le **même** bucket de modèles (son nom ne comporte pas de composant d'environnement) — *code uniquement*.

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque environnement possède son propre service et ses propres jobs. Un déploiement précompilé Cloud Deploy met en miroir son image comme le chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Jobs d'initialisation et SQL personnalisé (Groupe 9) {#lab-9--initialisation-jobs--custom-sql-group-9}

> **Objectif :** remplacer le job de téléchargement de modèles du module par votre propre job d'initialisation, ajouter un
> job planifié et comprendre pourquoi les scripts SQL personnalisés sont refusés.

**Vous allez :** fournir un job d'initialisation qui télécharge deux modèles dans le stockage · ajouter un job nocturne
qui les actualise · relire les deux · constater que l'apply refuse le SQL personnalisé.
**Durée :** 25 à 30 min · **Coût :** faible (exécution de jobs ; chaque instance de job est facturée pendant son exécution) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécuter des scripts SQL personnalisés depuis GCS sur la base de données. Non applicable pour Ollama. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL en tant qu'utilisateur racine de la base de données. |
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run à exécuter une fois pendant ou après le déploiement. Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré. |
| `cron_jobs` | `[]` | Yes | Tâches récurrentes planifiées déployées en tant que Cloud Run jobs déclenchés par Cloud Scheduler. |

**Fonctionnement des jobs dans ce module.** Lorsque `initialization_jobs` est vide, la configuration d'Ollama
ajoute un job, `model-pull`, mais **uniquement** lorsque `default_model` est défini (Lab 19). Vos propres
`initialization_jobs` s'exécutent à côté ; seul un job nommé explicitement `model-pull` le remplace. Les jobs utilisent l'image Ollama sauf si vous définissez `image`. Sur Cloud Run, ils
reçoivent l'environnement standard du service (de sorte que `OLLAMA_MODELS` est déjà défini — les exemples le
rappellent par souci de clarté), mais ils ne montent **que** les volumes qu'ils nomment, si bien qu'un job écrivant des modèles doit
lister `mount_gcs_volumes = ["ollama-models"]` sous peine d'écrire sur son propre disque jetable. Le binaire `ollama` est le seul
outil utile dans l'image : il n'a ni `curl`, ni `wget`, ni `python3`, et son `/bin/sh` est dash, de sorte que
`set -o pipefail` et la syntaxe spécifique à bash échouent. `custom_sql_scripts_*` nécessitent une base de données et ne font rien
ici.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
initialization_jobs = [{
  name              = "lab-pull"
  description       = "Pull two models into the GCS model store"
  command           = ["/bin/sh", "-c"]
  args              = ["ollama serve & P=$!; until ollama list >/dev/null 2>&1; do sleep 2; done; ollama pull qwen2.5:0.5b && ollama pull all-minilm; S=$?; kill $P; exit $S"]
  env_vars          = { OLLAMA_MODELS = "/mnt/gcs/ollama/models", OLLAMA_HOST = "127.0.0.1:11434" }
  mount_gcs_volumes = ["ollama-models"]
  cpu_limit         = "2000m"
  memory_limit      = "4Gi"
  timeout_seconds   = 1800
  execute_on_apply  = true      # run it during this apply
}]
cron_jobs = [{
  name              = "lab-refresh"
  schedule          = "0 3 * * *"     # 03:00 UTC daily: re-pull to pick up updated tags
  command           = ["/bin/sh", "-c"]
  args              = ["ollama serve & P=$!; until ollama list >/dev/null 2>&1; do sleep 2; done; ollama pull qwen2.5:0.5b; S=$?; kill $P; exit $S"]
  env_vars          = { OLLAMA_MODELS = "/mnt/gcs/ollama/models", OLLAMA_HOST = "127.0.0.1:11434" }
  mount_gcs_volumes = ["ollama-models"]
  memory_limit      = "2Gi"
  timeout_seconds   = 1800
}]
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée le job `lab-pull` et l'exécute pendant l'apply (l'apply attend sa fin), puis
crée le job `lab-refresh` doté d'un déclencheur Cloud Scheduler. ~5 à 10 minutes, la majeure partie étant consacrée au
téléchargement.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
gcloud run jobs executions list --job="$SERVICE-lab-pull" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep lab-refresh
in_vpc "curl -sS $SERVICE_URL/api/tags"          # both models listed
```

Le service liste les modèles qu'il n'a pas téléchargés lui-même car il lit le même bucket.
*Les jobs fournis par le module et par l'appelant, `execute_on_apply` et les jobs cron ont été vérifiés sur
`Odoo_CloudRun` et `App_CloudRun`, Groupes 6 à 7 ; ce job Ollama relève uniquement du code.
La boucle de disponibilité (readiness) `ollama list` est celle qu'utilise le script fixe `model-pull`, vérifiée de bout en bout
dans la référence de base (baseline) du 14-09-2026.*

Soumettez ensuite `enable_custom_sql_scripts = true` et lisez l'erreur du plan : *"enable_custom_sql_scripts
= true requires database_type to be set to a valid database engine (not "NONE")."*

#### Pour aller plus loin {#explore-further-6}

- Exécuter immédiatement le job planifié au lieu d'attendre : `gcloud scheduler jobs run <the lab-refresh scheduler name> --project="$PROJECT" --location="$REGION"`, puis lire son exécution avec `gcloud run jobs executions list`.
- Lire les logs d'une exécution ayant échoué : `gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-lab-pull\"" --project="$PROJECT" --limit=50 --format="value(textPayload)"`.

#### Points de vigilance {#watch-out-for-7}

- **Ne nommez aucun de vos propres jobs `model-pull`.** Cela remplacerait le job automatique.
- **Les jobs Cloud Run disposent d'un plancher de 512 Mio / 1 vCPU.** Maintenez chaque job à ou au-dessus de ce seuil.
- Un job qui n'arrête jamais le processus d'arrière-plan `ollama serve` s'exécute jusqu'à son expiration (timeout) et est signalé comme
  ayant échoué — pensez toujours à le `kill`, comme ci-dessus.
- Plusieurs jobs tirant du contenu dans le stockage en même temps (ou un job tirant du contenu pendant que le service en tire également) n'ont pas été testés ; espacez-les dans le temps.

#### Rétablir {#revert-7}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Les jobs et le planificateur sont supprimés ; les modèles qu'ils ont tirés restent dans le bucket. Supprimez-en un avec `in_vpc "curl -sS -X DELETE $SERVICE_URL/api/delete -d '{\"model\":\"all-minilm\"}'"`.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** relire le bucket des modèles et son point de montage GCS Fuse, prouver qu'un modèle tiré survit à une nouvelle révision, et ajouter un bucket ainsi qu'un deuxième point de montage sans perdre le montage des modèles.

**Vous allez :** inspecter le bucket et le point de montage · effectuer une opération d'écriture, de redémarrage et de lecture sur le magasin de modèles · ajouter un bucket et un deuxième point de montage de manière sécurisée · découvrir deux paramètres auxquels faire attention.
**Temps :** 25 min · **Coût :** faible (stockage dans les buckets) · **Prérequis / configuration externe :** un modèle tiré (tâche 2). Les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Provisionner les buckets GCS définis dans storage_buckets. Le bucket des modèles est toujours créé. **Ce n'est pas le cas — voir ci-dessous :** `false` ignore également le bucket des modèles. |
| `storage_buckets` | `[]` | **No** | Buckets GCS supplémentaires à provisionner. Le bucket de modèles Ollama est toujours créé automatiquement. |
| `enable_nfs` | `false` | **No** | Provisionner et monter un dossier réseau partagé (NFS) dans le conteneur. Non requis pour Ollama (utilise GCS). |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers où le volume NFS est monté. |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **No** | Buckets GCS supplémentaires à monter en tant que volumes du système de fichiers. Le bucket de modèles Ollama est toujours ajouté à la fin. |
| `manage_storage_kms_iam` | `false` | **No** | Créer une clé KMS CMEK pour le chiffrement GCS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Activer le chiffrement CMEK pour Artifact Registry. |

**Où Ollama conserve son état.** Un seul bucket, `<tenant-prefix>-models`, créé par le module avec `force_destroy = true`, sans version de fichier et avec un accès uniformisé au niveau du bucket, monté en lecture-écriture sur `/mnt/gcs` (options de montage `implicit-dirs`, `metadata-cache-ttl-secs=60`). Ollama écrit les modèles dans `OLLAMA_MODELS=/mnt/gcs/ollama/models` sous forme de fichiers blob adressés par leur contenu accompagnés de petits manifestes — des fichiers entiers, écrits une seule fois, ce qui correspond au type de charge de travail que GCS Fuse gère bien. Tout le reste dans le conteneur est temporaire.

**Deux paramètres à connaître.**

- `gcs_volumes` : vos entrées sont **ajoutées** au montage des modèles. Le nom `ollama-models` appartient au module : une de vos entrées portant ce nom est ignorée, utilisez donc un autre nom. *Lisez le code.*
- `create_cloud_storage = false` ignore **tous** les buckets du module, y compris le bucket des modèles, alors que le service continue de le monter par son nom — la révision ne parviendrait pas à démarrer (*code uniquement*). Laissez-le sur `true`.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
storage_buckets = [
  { name_suffix = "modelfiles" },                               # a new bucket: gcs-<service>-modelfiles
]
gcs_volumes = [
  # A new read-only mount; bucket_name empty = derived from the storage_buckets entry "modelfiles"
  { name = "modelfiles", bucket_name = "", mount_path = "/mnt/modelfiles", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Crée `gcs-$SERVICE-modelfiles` et déploie une nouvelle révision avec les deux volumes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep -E "${PREFIX}"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect $MODELS_BUCKET at /mnt/gcs and gcs-$SERVICE-modelfiles at /mnt/modelfiles (read-only)
```

**Écriture, redémarrage et lecture sur le magasin de modèles.** Forcez une nouvelle révision et confirmez que le modèle est toujours présent sans avoir à le retélécharger :

```bash
gcloud storage ls "gs://$MODELS_BUCKET/ollama/models/manifests/" -r | head
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
in_vpc "curl -sS $SERVICE_URL/api/tags"          # the Task 2 model is still listed
```

(La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.) *Les volumes GCS fournis par le module ainsi qu'un cycle écriture–redémarrage–lecture ont été vérifiés sur `Odoo_CloudRun`, Groupe 11 ; sur ce module, la référence (baseline) du 2026-09-14 a observé le modèle tiré listé par `/api/tags` depuis le bucket.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://$MODELS_BUCKET" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-8}

- **La suppression du déploiement supprime tous les modèles** (`force_destroy = true`).
- La suppression d'une entrée de `storage_buckets` supprime ce bucket ainsi que son contenu.
- `enable_nfs` n'ajoute rien pour Ollama : rien ne pointe vers le partage à moins de déplacer également `OLLAMA_MODELS`, ce qui n'a pas été testé. Cela nécessite également la VM NFS partagée.
- L'élément `public_access_prevention` du bucket des modèles est `inherited`, et non `enforced` : il est privé, sauf si une politique d'organisation ou de projet, ou une tierce personne, accorde un accès public. Ne le faites pas.

#### Rétablir {#revert-8}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-modelfiles` et revient au propre montage de modèles du module.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » d'Ollama et les vérifications au moment de la planification (plan-time) qui garantissent sa cohérence.

**Vous allez :** confirmer l'absence de base de données, de socket et de job de base de données · constater que les sécurités du socle refusent les fonctionnalités de base de données · apprendre pourquoi `database_type` doit rester `NONE`.
**Temps :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Défini sur 'NONE' pour Ollama — aucune base de données n'est provisionnée. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré. Non utilisé par Ollama (pas de base de données). Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données possède toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |

**Ce qui s'applique ici.** `database_type = "NONE"` est la seule option proposée par le formulaire. Avec elle, le
socle ne recherche aucune instance Cloud SQL, ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun
job `db-create`/`db-init`, et le wrapper configure en dur `enable_cloudsql_volume = false`, de sorte qu'il n'y a
aucun socket `/cloudsql`. `database_password_length` n'est lu que lorsqu'un mot de passe est généré, il est donc
inerte. Les alias `db_*_env_var_name` (Groupe 0) sont transmis au socle mais n'ont aucune
valeur de base de données à exposer.

#### Étape 1 — Configurer {#step-1--configure-9}

Rien à modifier. Vous pouvez éventuellement soumettre `enable_auto_password_rotation = true` (Groupe 6) pour observer le
déclenchement d'une règle de validation (guard).

#### Étape 2 — Appliquer {#step-2--apply-9}

Aucune modification n'est nécessaire pour la relecture. Une vérification de garde échoue lors du plan et ne modifie rien.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.metadata.annotations)" | grep -i cloudsql      # nothing
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -E "DB_|PASSWORD"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~db-"   # nothing
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"    # nothing app-owned
```

Ne vous attendez à aucune annotation Cloud SQL, à aucun job de base de données ni à aucun secret de base de données. Le socle peut tout de même
injecter des variables `DB_*` vides ou de substitution ; Ollama ne les lit pas. *Vérifié sur
`App_CloudRun` avec `database_type = "NONE"`
et `enable_cloudsql_volume = false` ; non rejoué sur Ollama.*

#### Points de vigilance {#watch-out-for-9}

- N'essayez pas d'"ajouter" une base de données en modifiant `database_type` : le formulaire n'autorise que `NONE`, et
  Ollama n'utilise rien de tel.
- Les règles de garde qui refusent `enable_custom_sql_scripts` et
  `enable_auto_password_rotation` avec `NONE` (Labs 6, 9) reposent sur les mêmes vérifications du socle.

#### Rétablir {#revert-9}

Rien à annuler.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire et ajuster les sondes d'Ollama, comprendre pourquoi le test de disponibilité (uptime check) ne peut pas exister sur un service interne,
> et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter les sondes en direct et en modifier une · demander un test de disponibilité et constater qu'aucun n'est créé · ajouter une alerte de latence des requêtes · apprendre quels champs de ce groupe sont inertes.
**Temps :** 20 min · **Coût :** faible (règle d'alerte) · **Prérequis :** `support_users` (Lab 2) si
vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage de Cloud Run. Ollama a besoin d'un délai initial plus long pour charger les modèles depuis GCS. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité de Cloud Run. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage transmise à la configuration Ollama_Common. Le point de terminaison / d'Ollama répond dès que le serveur est prêt. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité transmise à la configuration Ollama_Common. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle, Services_GCP fournit un registre Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 jours, conformément à Services_GCP. |

**Quels champs de sonde sont actifs.** `startup_probe` et `liveness_probe` sont transmis à la configuration d'Ollama,
que le socle lit pour configurer les sondes de la révision : les deux sont des requêtes HTTP `GET /` sur le port 11434, auxquelles
Ollama répond par `Ollama is running` dès que le serveur est démarré — il n'attend pas qu'un modèle soit chargé.
La sonde de démarrage autorise 30 s + 20 × 15 s ; la sonde de vivacité effectue une vérification toutes les 30 s après un délai de 60 s.
`startup_probe_config` et `health_check_config` sont également déclarés mais ne sont pas lus par ce module.
`max_images_to_retain`, `delete_untagged_images` et `image_retention_days` s'appliquent uniquement à un
Artifact Registry intégré (inline) ; sur un socle Services_GCP, le registre partagé gère sa propre politique de nettoyage
et ces paramètres n'ont aucun effet.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/version"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
uptime_check_config = { enabled = true, path = "/" }
alert_policies = [{
  name               = "ollama-slow-requests"
  metric_type        = "run.googleapis.com/request_latencies"
  comparison         = "COMPARISON_GT"
  threshold_value    = 60000           # ms — a generation slower than a minute
  duration_seconds   = 300
  aggregation_period = "300s"
  per_series_aligner = "ALIGN_PERCENTILE_99"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-10}

Génère une nouvelle révision suite à la modification de la sonde et crée votre règle d'alerte. Durée : environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E -A6 "startupProbe|livenessProbe" | grep -E "Probe|path:|periodSeconds|initialDelaySeconds|port:"
gcloud monitoring uptime list-configs --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"   # nothing
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Résultat attendu : la sonde de vivacité sur `/api/version` toutes les 60 s ; **aucun test de disponibilité** ; une règle
`$SERVICE-ollama-slow-requests`. Le socle crée un test de disponibilité uniquement pour un point de terminaison accessible depuis
l'Internet — l'URL `run.app` avec `ingress_settings = "all"`, ou un équilibreur de charge — et
uniquement lorsqu'au moins une instance reste active (warm). Un service interne n'en reçoit aucun, par conception. *Le câblage
des sondes via la configuration du module, les règles de test de disponibilité et `per_series_aligner` a été
vérifié sur `App_CloudRun` et
`Odoo_CloudRun` ; non rejoué sur Ollama.*

#### Pour aller plus loin {#explore-further-8}

- Surveillez l'échec éventuel d'une sonde dans les logs de la révision : `gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"probe\"" --project="$PROJECT" --limit=20 --format="value(timestamp,textPayload)"`.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — ce qui confirme quels champs sont actifs.
- Pour surveiller une instance Ollama interne, configurez une alerte sur les erreurs des **appelants** ou sur la baisse à zéro de `run.googleapis.com/container/instance_count`.

#### Points de vigilance {#watch-out-for-10}

- Maintenez les sondes sur un chemin peu coûteux (`/` ou `/api/version`). Ne sondez jamais `/api/generate` ou `/api/chat` :
  cela déclencherait une inférence à chaque sonde.
- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), utilisez un centile
  `per_series_aligner`, comme indiqué ci-dessus.

#### Rétablir {#revert-10}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 19 — Paramètres du module (Groupe 19) {#lab-19--module-settings-group-19}

> **Objectif :** télécharger un modèle dans le stockage lors du apply à l'aide de `default_model`, allouer suffisamment de temps au
> job, et vérifier que le modèle a bien atteint le compartiment (bucket) et le serveur.

**Vous allez :** configurer `default_model` et observer l'exécution du job `model-pull` pendant le apply · lire son
journal (log) et vérifier le contenu du bucket · exécuter une inférence sur le modèle téléchargé · voir comment la durée d'un téléchargement lent est
limitée.
**Temps :** 20 à 40 min, selon la taille du modèle · **Coût :** faible (stockage dans le bucket ; le job s'exécute
sur les ressources de CPU et de mémoire du service pendant le téléchargement) · **Prérequis / configuration externe :** aucun —
le job télécharge les données depuis le registre de modèles Ollama via l'Internet.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `default_model` | `""` | Oui | Modèle Ollama à télécharger lors du premier déploiement. Stocké dans GCS et chargé au démarrage. Laissez vide pour ignorer le téléchargement automatique. Valeurs courantes : 'llama3.2:3b' (rapide, ~2 Go), 'mistral' (7B, ~4 Go), 'llama3:8b' (8B, ~5 Go). (ex. : 'llama3.2:3b') |
| `model_pull_timeout_seconds` | `3600` | Oui | Délai d'attente (timeout) en secondes pour le job d'initialisation du téléchargement du modèle. Les grands modèles peuvent prendre 10 à 30 minutes lors du premier téléchargement. Plage valide : 300–7200. (ex. : 3600) |

**Ce que font ces paramètres.** Avec `default_model` non vide (et `initialization_jobs` vide — une
liste personnalisée remplace ce job, Lab 9), la configuration d'Ollama ajoute un job Cloud Run
`$SERVICE-model-pull` qui s'exécute **pendant l'apply** (`execute_on_apply = true`, jusqu'à deux
nouvelles tentatives). Il exécute le `model-pull.sh` du module avec l'image Ollama : il démarre `ollama serve` en
arrière-plan, attend qu'`ollama list` réponde, exécute `ollama pull <default_model>` dans
`/mnt/gcs/ollama/models` sur le point de montage des modèles, puis arrête le serveur. Le job obtient les mêmes
`cpu_limit` et `memory_limit` que le service ainsi qu'un délai d'attente de tâche de `model_pull_timeout_seconds`
(300 à 7 200 secondes, vérifié au moment du plan). L'apply attend la fin du job et échoue en cas d'échec. Modifier
`default_model` sur un déploiement en cours modifie le job, qui s'exécute donc à nouveau lors de cet **Update** ;
les modèles téléchargés précédemment restent dans le bucket.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
default_model              = "qwen2.5:0.5b"   # about 400 MB — quick to pull on CPU
model_pull_timeout_seconds = 1200
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Crée `$SERVICE-model-pull` et l'exécute ; le journal de déploiement affiche `Executing Job:`
et `✓ Job completed successfully`. Un petit modèle prend une ou deux minutes ; un modèle de 7B, plusieurs
minutes ou plus.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
gcloud run jobs executions list --job="$SERVICE-model-pull" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount,status.completionTime)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-model-pull\"" \
  --project="$PROJECT" --limit=50 --order=asc --format="value(textPayload)" \
  | grep -E "Ollama is ready|Pulling model|Pull complete|Done|ERROR"
gcloud storage ls "gs://$MODELS_BUCKET/ollama/models/manifests/registry.ollama.ai/library/"
in_vpc "curl -sS $SERVICE_URL/api/tags; echo; curl -sS $SERVICE_URL/api/generate -d '{\"model\":\"qwen2.5:0.5b\",\"prompt\":\"Say OK\",\"stream\":false}'"
```

Attendez-vous à une exécution réussie ; `Ollama is ready (attempt N)`, `Pulling model: qwen2.5:0.5b`,
`Pull complete. Stopping server...` et `Done.` dans le journal ; un répertoire de manifestes `qwen2.5` dans le
bucket ; et le modèle dans `/api/tags` avec une génération qui répond. *Le job `model-pull` fixe a
été vérifié de bout en bout sur les deux variantes dans la version de référence du 14-09-2026 : le job s'est terminé en 1/1 en 48 s (cette durée provient de la variante GKE), et `/api/tags` a listé
`qwen2.5:0.5b` (397 821 319 octets, `Q4_K_M`) — sur cette variante Cloud Run téléchargée dans son propre
bucket.*

#### Pour aller plus loin {#explore-further-9}

- Télécharger un modèle que le service ne peut pas contenir : définissez un `default_model` plus grand que ce que `memory_limit` permet.
  Le **pull** réussit (il s'agit uniquement d'un téléchargement), mais une génération qui l'utilise échoue ou redémarre
  l'instance. Le téléchargement et le service sont dimensionnés séparément dans votre esprit, même si le job et le
  service partagent ici une seule et même taille.
- Définir `model_pull_timeout_seconds = 300` avec un modèle de plusieurs gigaoctets : le job est arrêté à l'expiration du
  délai d'attente de la tâche, relancé deux fois, et l'apply échoue. *Code uniquement.*

#### Points de vigilance {#watch-out-for-11}

- **Le job s'exécute à nouveau chaque fois que sa définition change** — un nouveau `default_model`, un nouveau délai d'attente, de nouveaux vCPU ou de la
  mémoire. Télécharger à nouveau un modèle déjà présent dans le stockage est rapide (seules les couches manquantes sont téléchargées).
- `default_model` télécharge **un seul** modèle. Pour plusieurs, utilisez `initialization_jobs` (Lab 9), qui
  remplace ce job.
- Le job hérite de la taille du service : avec la configuration par défaut de 4 vCPU / 8 Go, il se situe bien au-dessus du
  seuil minimal des jobs Cloud Run fixé à 1 vCPU / 512 Mo, mais abaisser `cpu_limit` ou `memory_limit` le réduit également.
- Avant le correctif de la version 171, ce job échouait à chaque fois (le tiret rejetait `set -o pipefail` et
  l'image n'a pas de `curl`). Si vous copiez le script dans votre propre job, conservez-le en POSIX `sh` et testez
  la disponibilité (readiness) avec `ollama list`.

#### Rétablir {#revert-11}

```hcl
default_model              = ""
model_pull_timeout_seconds = 3600
```

Le job est supprimé ; le modèle téléchargé reste dans le bucket (supprimez-le avec `/api/delete`, Lab 9).

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Dimensionner et mettre à l'échelle** (Scale and size) en modifiant `cpu_limit`, `memory_limit` ainsi que les nombres d'instances et en cliquant sur
   **Update** sur la page des détails du déploiement — le module gère la spécification du service, par conséquent une modification
   manuelle via `gcloud` serait annulée lors du prochain apply. Voir le Lab 4.

3. **Mettre à jour Ollama** en modifiant `application_version` via **Update** ; le nouveau tag est mis en miroir et
   une nouvelle révision est déployée avec le même stockage de modèles. Voir le Lab 3.

4. **Gérer les modèles** via l'API, depuis l'intérieur du VPC :

   ```bash
   in_vpc "curl -sS $SERVICE_URL/api/tags"                                              # list
   in_vpc "curl -sS $SERVICE_URL/api/pull -d '{\"model\":\"<name:tag>\",\"stream\":false}'"   # add
   in_vpc "curl -sS -X DELETE $SERVICE_URL/api/delete -d '{\"model\":\"<name:tag>\"}'"        # remove
   gcloud storage du -s "gs://$MODELS_BUCKET"                                           # store size
   ```

   Ou laissez le module télécharger un modèle pendant l'apply (`default_model`, Lab 19).

5. **Jobs.** `gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"`
   affiche `model-pull` (si `default_model` est défini), `files-export` (Lab 7) ainsi que tous les jobs que vous avez ajoutés (Lab 9). Un job avec
   `execute_on_apply = true` ne s'exécute à nouveau lors d'un **Update** que si sa définition change ; lancez-le
   manuellement avec `gcloud run jobs execute "$SERVICE-model-pull" --project="$PROJECT" --region="$REGION" --wait`.

6. **Pointer vos applications vers celui-ci.** Donnez à chaque client la sortie `api_url` (pour les clients utilisant
   l'API d'Ollama) ou `api_url` + `/v1` (l'endpoint compatible OpenAI d'Ollama). Chaque client doit s'exécuter dans
   le même VPC avec **l'intégralité** du trafic sortant routé à travers lui (`ALL_TRAFFIC`), sous peine d'obtenir une erreur 404.

7. **Attention aux quotas régionaux.** La configuration par défaut maintient une instance de 4 vCPU / 8 Go active 24 h/24 et 7 j/7, ce qui mobilise
   les quotas de CPU et de mémoire de Cloud Run. Réduisez la voilure avec `min_instance_count = 0` via **Update** ;
   n'utilisez jamais `gcloud run services update --scaling=0`, ce qui fige définitivement le service à zéro instance
   tout en continuant de reporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # the model-pull job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-model-pull\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Ollama journalise une ligne `[GIN]` par requête API (statut, latence, chemin) et enregistre les chargements de modèles.
   Filtres de l'Explorateur de journaux (Logs Explorer) :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes
   (les générations sont longues ; un P99 de l'ordre de quelques dizaines de secondes est normal sur CPU), le nombre d'instances et l'utilisation
   du CPU et de la mémoire. La mémoire reste élevée lorsqu'un modèle est chargé (`OLLAMA_KEEP_ALIVE=24h`). Le
   module crée des règles d'alerte sur le CPU et la mémoire lorsque la surveillance est configurée (`support_users` ou
   `alert_policies`). Il n'y a **pas de test de disponibilité (uptime check)** sur le service interne par défaut (Lab 14).

3. **Piste d'audit (Audit trail)** — avec `enable_audit_logging = true` (Lab 5), les entrées d'accès aux données apparaissent dans
   **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

- **Erreur 404 depuis votre poste de travail ou depuis une application cliente :** il s'agit de l'entrée interne (ingress), et non d'une anomalie.
  Le titre `404 Page not found` l'identifie. Effectuez l'appel depuis l'intérieur du VPC et donnez au **client**
  un accès sortant via `ALL_TRAFFIC` (Lab 5).
- **Révision non saine / le service ne répond pas :** les sondes appellent `GET /` sur le port 11434, auquel Ollama
  répond dès que son serveur démarre. Lisez les journaux de révision pour identifier l'erreur de démarrage :
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **`/api/tags` vide après un redémarrage / modèles disparus :** vérifiez que la révision monte toujours
  `$MODELS_BUCKET` sur `/mnt/gcs`. Une variable `OLLAMA_MODELS` dans `environment_variables` déplace le stockage (Lab 6).
- **Échec du job `model-pull` :** listez les exécutions et lisez les logs de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="$SERVICE-model-pull" --project="$PROJECT" --region="$REGION"
  ```
  `ERROR: Ollama failed to start after 30 attempts` indique que le serveur local n'a jamais répondu
  `ollama list` ; un arrêt à exactement `model_pull_timeout_seconds` indique que le téléchargement est trop lent pour
  le délai d'expiration (timeout) ; une erreur de registre signifie généralement un nom de modèle ou un tag mal orthographié.
- **Échec de la génération, redémarrage d'instance ou `memory limit exceeded` :** le modèle ne rentre pas dans
  `memory_limit`. Utilisez un modèle plus petit ou plus fortement quantizé, ou augmentez la mémoire (Lab 4).
- **Première réponse très lente :** le modèle est chargé depuis GCS en mémoire (et en cas de passage à zéro instance, une
  instance démarre d'abord). Les requêtes suivantes sont plus rapides tant que le modèle reste chargé.
- **Échec de la mise en miroir de l'image :** un tag `application_version` inexistant fait échouer l'étape de mise en miroir ; lisez le
  log Cloud Build sous Cloud Build → History (Historique).
- **`Quota exceeded` / 503 sans logs lors d'un démarrage à froid (cold start) :** le quota de processeur ou de mémoire Cloud Run de la région est
  épuisé ; réduisez la taille d'autres services avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, ses jobs et les buckets, **y compris le bucket des modèles et tous les modèles qu'il contient** (il est créé avec `force_destroy = true`). Les ressources possédées par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

Les labs pratiques et ce guide peuvent laisser des éléments dont le module n'est pas propriétaire — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Prérequis (`in_vpc`) | Le job d'assistance `ollama-lab-client` | `gcloud run jobs delete ollama-lab-client --project="$PROJECT" --region="$REGION"` |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Une copie du stockage des modèles dans votre bucket d'archive | `gcloud storage rm -r "gs://<your-archive-bucket>/ollama-…"` |
| Lab 5 | La marque OAuth / l'écran de consentement (IAP) | ne peut pas être supprimé ; sans danger |
| Lab 5 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 5 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit. Dans ce wrapper, seuls les
métadonnées du module, les deux variables d'identité et les cinq alias `db_*_env_var_name` sont transmis au
socle. **Toutes les autres variables ci-dessous sont déclarées mais ne sont pas transmises — elles sont inertes peu importe ce que dit leur
description** (`requires_services`, `shared_users` et `technical_support_users` sont lues par
la plateforme, pas par Terraform). Le wrapper intègre en revanche en dur `container_image_source =
"prebuilt"`, `enable_image_mirroring = true`, `enable_cloudsql_volume = false` et désactive Redis.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Services GCP activés ou consommés par ce module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer les ressources. (par ex. `rad-module-creator@<your-project-id>.iam.gserviceaccount.com`) |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | **Inerte** (non transmis). |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur vrai (true) et que Services_GCP n'a pas préconfiguré la politique. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | **Inerte** (non transmis). |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** Pas de base de données. |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** Pas de base de données. |
| `application_description` | voir `variables.tf` | Oui | **Inerte.** Sa valeur par défaut décrit toujours l'application d'exemple du socle ; le champ actif est `description` (Groupe 3). |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | **Inerte.** L'image, `ollama/ollama`, provient de la configuration d'Ollama. |
| `container_image_source` | `"prebuilt"` | Oui | Détermine la source de l'image de conteneur. INERTE DANS CE MODULE, et la valeur par défaut le mentionne désormais : main.tf épingle container_image_source = 'prebuilt' avec enable_image_mirroring = true et container_build_config = &#123; enabled = false }, de sorte que le Socle met TOUJOURS en miroir ollama/ollama:&lt;application_version> et ne fait jamais de build. La modification de cette variable ne change rien. Elle avait auparavant pour valeur par défaut 'custom', ce qui décrivait un comportement qui ne se produit jamais — mesuré lors d'une campagne de test précédente, l'apply Cloud Run a exécuté mirror_image avec Source: ollama/ollama:0.3.14 et aucune étape de build, et les deux variantes ont abouti au même condensé (digest) mis en miroir. Cet épinglage est délibéré et correct (Ollama fournit une grande image tierce et le Dockerfile du module n'ajoute rien), mais notez que Ollama_Common/scripts/Dockerfile est donc du CODE MORT comportant un piège : il intègre en dur FROM ollama/ollama:latest sans argument de build ARG et build_args = &#123;}, donc si quiconque désépingle ceci pour le mettre à 'custom', un déploiement épinglé à une version spécifique ferait un build à partir de :latest et le pousserait sur le tag de version. |
| `container_port` | `11434` | Oui | **Inerte.** Le port, 11434, provient de la configuration d'Ollama. |
| `container_resources` | voir `variables.tf` | Oui | **Inerte.** Dimensionnez le conteneur avec `cpu_limit` et `memory_limit` (Groupe 4). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_cloudsql_volume` | `true` | Oui | **Inerte.** Le wrapper transmet `false` ; il n'y a pas de base de données. |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | `false` | Oui | **Inerte.** Le wrapper transmet `false` et des paramètres Redis vides. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | **Inerte** (non transmis) ; le socle découvre le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | **Inerte** (non transmis). |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Oui | **Inert** (Redis est désactivé en dur). |
| `redis_port` | `"6379"` | Oui | **Inert** (Redis est désactivé en dur). |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Ollama sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime et mise à l'échelle | Dimensionner le CPU et la mémoire pour le modèle servi, choisir entre une instance chaude (warm) et la mise à l'échelle à zéro (scale-to-zero), et répartir le trafic entre révisions |
| Lab 5 — Ingress, IAP, Cloud Armor et VPC Service Controls | Décider qui peut accéder à l'API non authentifiée : la garder en interne, voir ce que `all` exposerait, placer IAP ou un équilibreur de charge en amont, et demander un périmètre VPC-SC |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Voir ce que le job de sauvegarde copie lorsqu'il n'y a pas de base de données, et comment protéger le bucket des modèles |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization pour l'image mise en miroir et relire la politique ; comprendre ce que signifie la CI/CD pour un module sans build |
| Lab 9 — Jobs d'initialisation et SQL personnalisé | Remplacer le job de téléchargement de modèle par votre propre job d'initialisation, ajouter un job planifié, et comprendre pourquoi le SQL personnalisé est refusé |
| Lab 11 — Cloud Storage et NFS | Relire le bucket des modèles et son point de montage, prouver qu'un modèle téléchargé survit à une nouvelle révision, et apprendre pourquoi l'ajout d'un volume GCS supprime le montage des modèles |
| Lab 12 — Backend de base de données | Comprendre la configuration « sans base de données » d'Ollama et les garde-fous au moment du plan qui la maintiennent cohérente |
| Lab 14 — Observabilité et santé | Lire et ajuster les sondes d'Ollama, comprendre pourquoi le test de disponibilité par défaut ne peut pas exister sur un service interne, et ajouter une politique d'alerte personnalisée |
| Lab 19 — Paramètres du module | Télécharger un modèle pendant l'apply avec `default_model`, dimensionner le délai d'expiration (timeout) du job, et prouver que le modèle a atteint le bucket |
