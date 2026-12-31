---
title: "SearXNG sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez SearXNG sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/SearXNG_CloudRun.md @ ce7fdd13 sha256:b006786789d2 -->

# SearXNG sur Cloud Run — Guide de lab {#searxng-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/SearXNG_CloudRun)**

## Vue d'ensemble {#overview}


**Temps estimé :** parcours principal (Tâches 1–2) environ 25 à 35 minutes, dont la majeure partie passée à attendre le build de l'image ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 6 à 7 heures.

SearXNG est un méta-moteur de recherche auto-hébergé : il transmet une requête à de nombreux moteurs de recherche publics et renvoie les résultats fusionnés sans profiler la personne qui effectue la recherche. Le module **SearXNG on Cloud Run** le déploie en tant que service Cloud Run v2 unique (gen2) écoutant sur le port 8080. Il ne comporte **ni base de données ni bucket de stockage** (`database_type = "NONE"`, `storage_buckets = []` dans la configuration partagée) et crée exactement un secret, `SEARXNG_SECRET`, une clé aléatoire de 32 caractères que SearXNG utilise pour signer ses cookies et ses URLs de proxy d'images.

L'image est toujours **buildée** et non tirée (pulled) : un court Dockerfile `FROM searxng/searxng` ajoute une substitution de paramètres RAD (`settings.rad.yml`) et un wrapper de point d'entrée. Au démarrage, le wrapper écrit le secret réel dans le fichier de paramètres, active les **formats de sortie JSON et CSV** à côté de la page HTML, règle le limiteur de détection de bots à partir de `enable_limiter` (désactivé par défaut), pointe SearXNG vers Redis lorsqu'un tel service est configuré, puis passe le relais au point d'entrée d'origine. L'API JSON est la raison d'être de ce module (des appelants internes, tels qu'un workflow n8n, l'interrogent) et l'image d'origine la propose désactivée. Tout le reste (réseau, identité, sécurité et surveillance) provient du socle App_CloudRun.

Le wrapper corrige la mise à l'échelle : le service **passe toujours à zéro** (`min_instance_count` est défini de force à `0` dans le wrapper) et s'exécute avec au plus `max_instance_count` réplicas (3 par défaut), avec une facturation du processeur basée sur les requêtes.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les paramètres de moteur de recherche de SearXNG. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, incluant une recherche via la page HTML et via l'API JSON. Tout le monde fait cela.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables sur le formulaire de déploiement, numérotés par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers l'enchaînement : configuration → apply → vérification → exploration → retour arrière. Trois groupes (7, 9 et 12) concernent une base de données SQL que cette application ne possède pas ; ces labs expliquent ce que font les paramètres à la place dans ce cas.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer SearXNG avec les valeurs par défaut, lancer une recherche via la page HTML et l'API JSON, et trouver chaque ressource créée | 25–35 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter SearXNG sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Clôture (fence) uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Fixer `application_version` à une version spécifique de SearXNG et tracer la nouvelle image ainsi que la révision produite | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur, la mémoire et le plafond d'instances, comprendre pourquoi l'image doit rester `custom`, et répartir le trafic entre les révisions | 30–40 min | Non | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, choisir la manière dont les appels sortants vers les moteurs de recherche sortent, et placer une authentification Google devant une application sans connexion | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Comprendre pourquoi les paramètres de sauvegarde de base de données n'ont aucun effet ici, et ce qu'il y a à conserver à la place | 10 min | Non | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Découvrir pourquoi le SQL personnalisé n'a rien à exécuter ici, et ce que les paramètres de découverte NFS de ce groupe sélectionoraient | 10 min | Non | Aucun |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant SearXNG sur un nom d'hôte nip.io, et observer le blocage d'une sonde XSS | 30–40 min | **Oui** (équilibreur de charge, stratégie) | Aucun (domaine personnalisé optionnel : nécessite un DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse à une application stateless, et voir ce qu'un changement de révision conserve et perd | 20 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer depuis le service en cours d'exécution que SearXNG n'a pas de base de données, et découvrir le rôle du paramètre de base de données restant | 10 min | Non | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui interroge l'API JSON de SearXNG | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes en direct, identifier quel chemin de santé fonctionne depuis l'extérieur de Cloud Run, et ajouter une alerte sur le volume de requêtes | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Pointer SearXNG vers Redis, lire l'endpoint Valkey écrit par le wrapper et activer le limiteur de détection de bots | 20–30 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}


À la fin de ce lab, vous saurez :

- Déployer SearXNG depuis la plateforme RAD, l'interroger à la fois via la page HTML et l'API JSON, et localiser chaque ressource provisionnée par le module.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le secret ou la stratégie déployés.
- Expliquer pourquoi l'image doit être buildée plutôt que tirée, et à quel moment activer le limiteur.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}


- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même
  au préalable — la plateforme détecte automatiquement s'il existe déjà dans le
  projet cible et, sinon, le provisionne avant ce module (voir la tâche 1).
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

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple `searxngdemo1a2b3c4d`). La tâche 1 définit `SERVICE`, `SERVICE_URL` et `SECRET` (le secret `SEARXNG_SECRET`).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}


1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **SearXNG (Cloud Run)** dans la liste des **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme crée le secret `SEARXNG_SECRET`, build l'image avec Cloud Build (l'image
   amont `searxng/searxng` augmentée de la surcharge des paramètres RAD et du point d'entrée), et démarre
   le service. Il n'y a pas de base de données, pas de bucket et pas de job d'initialisation, si bien qu'un premier déploiement
   consiste essentiellement au build de l'image : comptez environ **10 à 20 minutes**, voire plus si `Services_GCP` doit
   être provisionné au préalable.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~searxng" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~searxng AND name~-key" --format="value(name.basename())" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "Secret: $SECRET"
   ```

La configuration de base par défaut : 1 vCPU / 512 Mo, **passage à l'échelle à zéro** (scale to zero, fixé par le wrapper) avec jusqu'à
trois instances, facturation du processeur basée sur les requêtes (`cpu_always_allocated = false`), gen2, trafic public entrant
(`ingress_settings = "all"`), pas de Cloud SQL, pas de NFS, pas de Redis, pas de bucket, et limiteur **désactivé**.
SearXNG ne comporte aucun mécanisme de connexion, de sorte que toute personne disposant de l'URL peut effectuer des recherches via votre instance et
interroger son API JSON jusqu'à ce que vous restreigniez l'accès (Lab 5) ou que vous activiez le limiteur (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}


1. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"          # expect 200 (the search page)
   curl -s "$SERVICE_URL/healthz" | grep -o "<title>[^<]*</title>"    # Google's 404 page, NOT the app
   ```

   Les sondes de démarrage et de vivacité appellent `/healthz` **à l'intérieur** de l'instance, où SearXNG y répond.
   De l'extérieur, le frontal de Cloud Run répond lui-même à `/healthz` avec la page `Error 404 (Not Found)!!1`
   de Google et la requête n'atteint jamais le conteneur — valeur mesurée sur ce
   module lors de l'exécution de base. Utilisez `/` pour tout test effectué depuis l'extérieur.

2. **Rechercher via la page HTML et l'API JSON.** Ouvrez `$SERVICE_URL` dans un navigateur et effectuez
   une recherche quelconque. Appelez ensuite l'API que le module est conçu pour exposer :

   ```bash
   curl -s "$SERVICE_URL/search?q=google+cloud+run&format=json" \
     | python3 -c "import json,sys; d=json.load(sys.stdin); print(len(d['results']), 'results'); print(d['results'][0]['url'])"
   curl -s -o /dev/null -w "csv: %{http_code}\n" "$SERVICE_URL/search?q=test&format=csv"   # expect 200
   ```

   Un ensemble de résultats et une URL constituent la réussite du test. Un code **403** sur `format=json` indique que le service
   exécute l'image d'origine et non le build RAD — voir le Lab 4. Il n'y a aucun compte de premier lancement ni de
   mot de passe administrateur : SearXNG n'en possède aucun.

3. Vérifiez les instructions transmises par le wrapper au conteneur et assurez-vous que la surcharge est bien en place :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print({e['name']: e.get('value', '<secret>') for e in c['env'] if e['name'].startswith(('SEARXNG','ENABLE_REDIS','REDIS','INSTANCE','AUTOCOMPLETE'))}); \
   print('port', c['ports'][0]['containerPort']); print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -i "searxng-rad-entrypoint" | head
   ```

   Attendu : `SEARXNG_BIND_ADDRESS = 0.0.0.0:8080`, `SEARXNG_SECRET` en tant que référence de secret,
   `SEARXNG_LIMITER = false`, `SEARXNG_LIMITER_PASS_IPS` vide et
   `SEARXNG_LIMITER_TRUSTED_PROXIES`, `ENABLE_REDIS = false`, `INSTANCE_NAME = SearXNG` ; port
   `8080` ; `maxScale` `3` et aucun `minScale` (zéro) ; `cpu-throttling` `true`. Lorsque le limiteur et
   Redis sont désactivés, le point d'entrée ne journalise rien de lui-même, il est donc normal d'obtenir une deuxième commande vide ; le Lab 21
   permet d'activer la journalisation.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> SearXNG sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires des alertes de surveillance. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par exemple, &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "search" } # lowercase keys/values
dedicated_service_account_id = "searxng-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: searxng-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~searxng-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud secrets describe "$SECRET" --project="$PROJECT" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# SearXNG still starts under the new identity (it must read SEARXNG_SECRET to boot)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la règle IAM du secret pour afficher l'attribution spécifique à ce secret :
  `gcloud secrets get-iam-policy "$SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte tous les jobs ainsi que le service ; effectuez
  cette opération au cours d'une période creuse. Effacer cette valeur ramène SearXNG vers le compte partagé.
- Vérifié sur App_CloudRun (compte dédié, étiquettes, règles d'alerte, barrière de protection) ; ce module n'ajoute rien au Groupe 2.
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

> **Objectif :** épingler SearXNG à une version déterminée et suivre le changement de version jusqu'à l'obtention
> d'une nouvelle image et d'une nouvelle révision.

**Vous allez :** affecter un tag d'image SearXNG à `application_version` · observer le déploiement
d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais être modifié.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** un tag d'image SearXNG
existant sur Docker Hub (`searxng/searxng`) ; choisissez-en un dans la liste des tags du projet.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"searxng"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le référentiel Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (par ex., 'searxng') |
| `application_version` | `"latest"` | Oui | Version de SearXNG à exécuter, sous la forme d'un tag exact de son image. 'latest' correspond à la version testée '2026.12.26-34c191342', de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, indiquez le tag exact de cette version et appliquez la configuration. |

`application_version` atteint le build en tant qu'argument de build `APP_VERSION`, et le Dockerfile
l'utilise dès sa première ligne (`FROM searxng/searxng:${APP_VERSION}`), de sorte que la version que vous choisissez correspond à la
version de SearXNG exécutée. Le nom d'affichage et la description (`display_name`, `description`) sont
des variables d'annexe masquées que ce wrapper ne transmet jamais au socle ; elles ne modifient en rien
le service.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<a-searxng-tag>"   # e.g. a dated tag from searxng/searxng on Docker Hub
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version exécute Cloud Build (~3–5 min) et crée une nouvelle révision. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The running SearXNG reports its version on its /config endpoint
curl -s "$SERVICE_URL/config" | python3 -c "import json,sys; print(json.load(sys.stdin).get('version'))"
```

Attendu : une image étiquetée avec votre version (ou son condensé/digest), une nouvelle révision, et `/config`
indiquant la version de SearXNG correspondante. L'API JSON doit toujours renvoyer des résultats (Tâche 2) : la
surcharge est réappliquée à chaque build. Les rebuilds pilotés par la version sont vérifiés sur
Odoo_CloudRun ; la relecture `/config` n'a pas été mesurée sur ce module.

#### Pour aller plus loin {#explore-further-1}

- Réappliquez la configuration avec `application_version = "latest"` : cela correspond à la version testée
  `2026.12.26-34c191342`, et l'image est étiquetée avec cette version. Un nouveau build réutilise le tag, par conséquent
  pour distinguer deux builds, lisez le **condensé (digest)** de l'image à partir de la révision
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le
  formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; toute modification crée un service
  ainsi qu'un secret entièrement nouveaux, tout en rendant orphelins ou en détruisant les anciens.
- **Un rebuild du même tag n'atteint pas toujours le service en cours d'exécution.** Lors de l'exécution de référence, une image `latest` reconstruite a laissé le service sur l'ancien digest jusqu'à ce qu'une nouvelle révision soit forcée. Si `/config` affiche toujours l'ancienne version, forcez-en une (l'astuce `LAB_RESTART` du Lab 11).
- SearXNG renomme des paramètres entre les versions ; la modification apportée par ce module est minime (`use_default_settings: true` plus secret, limiteur et formats), mais lisez les notes de version avant de sauter plusieurs versions.

#### Rétablir {#revert-1}

Définissez `application_version = "latest"` et faites apply, ou conservez le tag épinglé.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner SearXNG pour son trafic, comprendre pourquoi son image doit être construite et déployer en toute sécurité avec le fractionnement du trafic.

**Vous allez :** augmenter le CPU/la mémoire et le plafond d'instances · relire ce que le wrapper corrige et ce qu'il vous permet de modifier · voir ce que `container_image_source = "prebuilt"` coûterait · tagger et fractionner le trafic entre les révisions.
**Durée :** 30–40 min · **Coût :** nul au repos — le service passe toujours à zéro · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur SearXNG. |
| `container_image_source` | `"custom"` | **No** | Détermine comment l'image de conteneur est sourcée. 'custom' (la valeur par défaut) effectue le build à partir de SearXNG_Common/scripts/Dockerfile, qui est le SEUL mécanisme de livraison pour settings.rad.yml — la modification qui active les formats de sortie JSON/CSV, permet de contrôler le limiteur depuis enable_limiter et injecte $SEARXNG_SECRET. 'prebuilt' déploie l'image standard searxng/searxng, qui livre json/csv DÉSACTIVÉS et le limiteur activé SANS CONDITION, de sorte que chaque requête API renvoie HTTP 403 tandis que l'interface utilisateur HTML continue de fonctionner, et enable_limiter/limiter_pass_ips n'ont aucun effet ; ne le choisissez que si vous n'avez pas besoin de l'API REST. (par ex., 'custom' ou 'prebuilt') |
| `container_image` | `""` | Yes | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image SearXNG par défaut. À modifier lors du déploiement d'une image personnalisée ou mise en miroir. (par ex., 'us-docker.pkg.dev/my-project/my-repo/searxng:latest') |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur. Cloud Run Gen2 avec un CPU toujours actif nécessite au moins 1 CPU ; augmentez pour un trafic plus important. (ex. : '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. SearXNG nécessite au moins 256Mi ; 512Mi est recommandé. (par ex., '512Mi', '1Gi') |
| `cpu_always_allocated` | `false` | Yes | Lorsque défini sur true, le CPU est alloué à tout moment (cpu_idle=false, facturation basée sur les instances). Par défaut à false (facturation basée sur les requêtes) : SearXNG est un proxy de recherche sans état (stateless) sans travail d'arrière-plan en cours de processus, de sorte que le CPU n'est nécessaire que lors du service d'une requête. |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `60` | Yes | Durée maximale en secondes autorisée par Cloud Run pour qu'une seule requête se termine avant de renvoyer un délai d'attente (timeout) 504. Plage valide : 0 à 3 600. (ex. : 60) |
| `max_instance_count` | `3` | Yes | Nombre maximal d'instances Cloud Run à monter en charge. Agit comme un plafond de coûts et limite la capacité de recherche concurrente. (par ex., 3, 10) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. Non utilisé par SearXNG. |

Ce qui est actif ici, lu à partir du wrapper : `cpu_limit`, `memory_limit` et `max_instance_count`
atteignent le service via la configuration partagée ; le **minimum d'instances est fixé à 0** par le
wrapper, et la variable `min_instance_count` de l'annexe n'est pas utilisée du tout. SearXNG effectue tout son
travail à l'intérieur d'une requête (il répartit la requête entre les moteurs et fusionne les réponses), il n'y a donc pas
de travail d'arrière-plan que le CPU basé sur les requêtes pourrait affamer, c'est pourquoi `cpu_always_allocated` a pour valeur par défaut
`false`.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: more parallel engine requests per query
memory_limit         = "1Gi"
max_instance_count   = 5         # more concurrent searches before requests queue
timeout_seconds      = 120       # slow upstream engines
service_labels       = { tier = "search" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/search?q=test&format=json"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 1Gi`, `maxScale: '5'`, **pas de `minScale`** (toujours zéro),
`cpu-throttling: 'true'`, `timeoutSeconds: 120`, plus votre label et votre annotation. Après une période
d'inactivité, la première recherche subit un démarrage à froid (cold start) ; les suivantes non. Le redimensionnement et les labels sont vérifiés sur
Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-2}

- **Pourquoi `custom` importe (à lire, ne pas appliquer).** `container_image_source = "prebuilt"` déploie l'
  image standard `searxng/searxng` sans la modification RAD. Lors de l'exécution de référence, avant que la valeur par défaut
  ne soit corrigée, exactement cette configuration servait la page HTML et la recherche HTML normalement tandis que
  `format=json` et `format=csv` renvoyaient **403**. `enable_limiter` et `limiter_pass_ips`
  cessent également de fonctionner, car l'image standard ne les lit jamais. Conservez `custom`.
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
  chaque balise obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, entraînent l'échec du plan.

#### Points de vigilance {#watch-out-for-2}

- Vous ne pouvez pas maintenir une instance chaude sur ce module : il n'y a pas de champ de formulaire qui atteigne le minimum du service. Chaque recherche après environ 15 minutes d'inactivité subit un démarrage à froid (cold start).
- `container_port` (Annexe) doit rester 8080 : le wrapper définit `SEARXNG_BIND_ADDRESS =
  0.0.0.0:8080`, de sorte que SearXNG écoute là quel que soit le port indiqué.
- Davantage d'instances sont sûres sans Redis lorsque le limiteur est désactivé, car SearXNG ne conserve rien
  entre les requêtes. Avec le limiteur activé, chaque instance partage ses compteurs via Redis
  (Lab 21).

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
max_instance_count  = 3
timeout_seconds     = 60
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (revert) crée une révision supplémentaire.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de SearXNG, décider de la manière dont ses
> appels sortants vers les moteurs de recherche sortent, et exiger une connexion Google avant que quiconque ne puisse effectuer de recherches.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'all' pour l'internet public, 'internal' pour un accès exclusif au VPC, ou 'internal-and-cloud-load-balancing' en présence d'un équilibreur de charge en amont. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé via le réseau VPC. Utilisez 'ALL_TRAFFIC' ou 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy pour exiger une authentification par identité Google avant d'accéder à SearXNG. Recommandé pour les déploiements internes ou réservés à une organisation. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe). `internal` est le paramètre naturel pour un SearXNG qui ne
sert que des appelants de serveur à serveur à l'intérieur du VPC :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/` renvoie 200. Le comportement de l'ingress et d'IAP
est vérifié sur Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-3}

- **Egress.** Tout le travail de SearXNG consiste en des appels HTTPS sortants vers des moteurs de recherche publics. Avec la valeur par défaut
  `PRIVATE_RANGES_ONLY`, seul le trafic de plage privée entre dans le VPC et ces appels quittent Cloud Run
  directement. `ALL_TRAFFIC` les achemine plutôt via le VPC et Cloud NAT (l'exécution de référence
  a confirmé la présence de Cloud NAT et le retour de résultats pour les recherches), ce qui attribue aux recherches une
  adresse NAT. Appliquez-le et confirmez qu'une recherche JSON renvoie toujours des résultats.
- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` renvoie
  désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de recherche.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`. IAP convient aux utilisateurs consultant la page HTML ; un
  appelant de type serveur à serveur pour l'API JSON aura alors besoin d'un jeton d'identité.
- **Des barrières de sécurité, sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet dépourvu
  d'écran de consentement. Le plan échoue avant que quoi que ce soit ne soit modifié. C'est délibéré : activer IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait SearXNG inaccessible pour
  tout le monde.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic d'entrée interne (ingress) ;
  la page `Error 404 (Not Found)!!1` de Google = absence de permission d'appel (invoker) **ou** un chemin géré par le front-end,
  tel que `/healthz` ; la page 404 propre à SearXNG = chemin erroné.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.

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
| `environment_variables` | voir `variables.tf` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution (runtime). À utiliser pour la configuration de SearXNG, telle que le nom d'instance, le fournisseur d'autocomplétion ou des paramètres personnalisés (par exemple, &#123; INSTANCE_NAME = "Mon SearXNG", AUTOCOMPLETE = "google" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secret Secret Manager injectées en tant que variables d'environnement. Association entre le nom de la variable d'environnement et le nom du secret Secret Manager (par exemple, &#123; EXTRA_SECRET = "mon-secret-searxng" }). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Nombre de secondes à attendre après la création d'un secret avant de continuer. Permet d'attendre la fin de la réplication globale de Secret Manager. Plage valide : 0–300. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (ex. : '2592000s' pour 30 jours). |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation de mot de passe. Non applicable à SearXNG — laissez à false. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation de secret avant de redémarrer le service. (ex. : 90) |

`enable_auto_password_rotation` et `rotation_propagation_delay_sec` figurent dans ce groupe mais effectuent la rotation
du mot de passe de la **base de données**, ce que cette application ne possède pas. Le job de rotation n'est créé que lorsque le
socle trouve une base de données pour l'application ; par conséquent, sur SearXNG, ils ne modifient rien et doivent être conservés
sur leurs valeurs par défaut. Le secret que cette application possède, `SEARXNG_SECRET`, est généré une seule fois et n'est jamais soumis à une rotation par
le module.

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les règles d'organisation limitant l'emplacement) :

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Définissez ensuite :

```hcl
environment_variables = {
  INSTANCE_NAME        = "SearXNG"         # restate the module defaults: this map REPLACES them
  AUTOCOMPLETE         = ""
  SEARXNG_BIND_ADDRESS = "0.0.0.0:8080"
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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — et pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et cochez `gcloud secrets describe "$SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans le `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification ; rien ne déclenche la rotation de `SEARXNG_SECRET`. Si vous
  veniez à le remplacer, les cookies de préférences existants et les liens du proxy d'images cesseraient d'être valides.
- Vérifié sur App_CloudRun (variables en clair et secrètes, déplacement automatique vers Secret Manager, libellés et annotations).

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre le rôle des paramètres de sauvegarde pour une application sans base de données, et ce
> qu'il y a à conserver à la place.

**Vous allez :** confirmer l'absence de planificateur de sauvegardes ou de job d'exportation · comprendre pourquoi une importation n'est pas une
opération utile à demander ici · noter les deux éléments qu'il est utile de conserver pour un déploiement SearXNG.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les jobs de sauvegarde automatisés. SearXNG est sans état (stateless) ; ce planning s'applique uniquement si les sauvegardes sont configurées séparément (par exemple, '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le compartiment GCS de sauvegarde. |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'importation unique lors du déploiement. Généralement non utilisé pour SearXNG. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'importation de sauvegarde. Utilisez 'gcs' ou 'gdrive'. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. (ex. : 'sql', 'tar', 'gz') |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

Ce que cela fait ici, d'après le code :

- Le planificateur de sauvegardes et le job d'exportation du socle sauvegardent une **base de données Cloud SQL**. La
  configuration partagée définit `database_type = "NONE"`, de sorte que le socle ne cherche aucune base de données pour cette application
  et n'en crée aucune. `backup_schedule` ne modifie donc rien. `backup_retention_days`
  n'a aucune incidence : il ne s'agit pas d'une règle de cycle de vie de bucket, mais de la durée au bout de laquelle un job de sauvegarde supprime
  ses propres archives, or ce site ne comporte aucun job de sauvegarde. Le socle crée tout de même le
  bucket `gcs-$SERVICE-backups` pour chaque déploiement ; rien n'y écrit.
- **Ne configurez pas `enable_backup_import = true`.** Sur un module sans base de données qui ne dispose d'aucun dossier sur
  le disque partagé ni de bucket propre, comme c'est le cas ici, le socle
  refuse normalement une importation au moment du plan. Cependant, cette vérification lit la propre entrée `database_type` du socle,
  que ce wrapper ne transmet pas — la vérification observe donc ici la valeur par défaut du socle (`POSTGRES`)
  et ne se déclenche pas. Les conséquences exactes d'un apply n'ont pas été mesurées. De toute façon, il n'y a aucune base de données
  vers laquelle importer.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à configurer. Consultez plutôt les mécanismes de sauvegarde en retour.

#### Étape 2 — Appliquer {#step-2--apply-5}

Aucun apply.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect no …-backup-schedule scheduler job and no …-db-export job
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)" 2>/dev/null   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

L'absence des jobs de sauvegarde avec `database_type = "NONE"` relève uniquement du *code* sur ce module — fiez-vous
plutôt aux commandes de liste ci-dessus qu'à cette phrase. Le chemin de sauvegarde de la base de données proprement dit est
vérifié sur App_CloudRun.

#### Pour aller plus loin {#explore-further-5}

- Ce qu'il y a à conserver pour SearXNG : l'**image** (Artifact Registry conserve chaque build ;
  `application_version` identifie une version exacte, de sorte qu'un rebuild est reproductible) et la valeur
  **`SEARXNG_SECRET`**, si vous souhaitez que les cookies de préférences existants survivent à un redéploiement dans un autre projet :
  `gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"`. Tout ce qu'un
  utilisateur configure dans **Preferences** est stocké dans le cookie du navigateur de cet utilisateur, et non sur le serveur.

#### Points de vigilance {#watch-out-for-5}

- Les préférences d'un utilisateur résident dans un cookie signé avec `SEARXNG_SECRET` ; un nouveau secret (par exemple lors d'un
  déploiement récent) les réinitialise aux valeurs par défaut. Il n'y a aucune donnée côté serveur à perdre.

#### Rétablir {#revert-5}

Rien à annuler.

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build pour les builds et déploiements automatisés lors d'un push de code. Nécessite github_repository_url et une authentification. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger a la valeur true. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (Personal Access Token) utilisé pour authentifier Cloud Build. Requis lorsque enable_cicd_trigger a la valeur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token pour les dépôts d'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du déclencheur Cloud Build. Contrôle les branches, les chemins de fichiers et les variables de substitution. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Cloud Deploy géré avec des étapes de promotion. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe). Le mode d'application est le paramètre `ALWAYS_ALLOW` du socle :
ce wrapper déclare `binauthz_evaluation_mode` uniquement en tant que variable d'annexe masquée et ne
le transmet pas, il ne peut donc pas être modifié depuis le formulaire.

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

#### Pour aller plus loin {#explore-further-6}

- **Barrière de sécurité.** Soumettez `enable_cloud_deploy = true` sans `enable_cicd_trigger` : le plan échoue avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services d'étape `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service et sa propre copie du secret du module.
- Vérifié sur App_CloudRun (relecture de Binary Authorization et règle de sécurité Cloud Deploy au moment du plan) ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et relèvent du *code uniquement* pour ce module.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre pourquoi le SQL personnalisé n'a rien à exécuter ici, et ce que les deux paramètres
> de découverte NFS de ce groupe permettraient de sélectionner.

**Vous allez :** comprendre pourquoi les paramètres custom-SQL sont inactifs pour cette application · trouver le serveur NFS qu'un `nfs_instance_name` vide sélectionnerait.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à SearXNG (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant des scripts SQL. Non applicable à SearXNG. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à SearXNG. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL en tant qu'utilisateur root. Non applicable à SearXNG. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

- Le job custom-SQL ne s'exécute que lorsque le module socle trouve une base de données pour l'application ; avec `database_type = "NONE"` ce n'est pas le cas, donc rien ne s'exécuterait. Comme dans le lab 7, la vérification au moment du plan qui refuse normalement `enable_custom_sql_scripts = true` sur un module sans base de données lit une variable que ce wrapper ne transmet pas, donc sur SearXNG elle ne se déclenche pas. Laissez `enable_custom_sql_scripts` désactivé.
- `nfs_instance_name` et `nfs_instance_base_name` sont transmis au module socle mais n'ont d'importance que lorsque `enable_nfs = true` (lab 11), que ce module laisse désactivé. Avec NFS activé, un `nfs_instance_name` vide découvre automatiquement le serveur NFS partagé que `Services_GCP` fournit ; un nom épingle une VM spécifique ; et `nfs_instance_base_name` nomme la VM que le module socle crée lui-même uniquement dans un déploiement autonome sans `Services_GCP`. La même découverte fournit également l'hôte **Redis** par défaut dans le lab 21, car cette VM NFS héberge également Redis.

#### Étape 1 — Configurer {#step-1--configure-7}

Rien à configurer. Examinez le serveur que la découverte choisirait :

#### Étape 2 — Appliquer {#step-2--apply-7}

Aucun apply.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" \
  --format="table(name,zone.basename(),networkInterfaces[0].networkIP,status)"
```

C'est le serveur qu'un `nfs_instance_name` vide sélectionnerait, et son IP est l'hôte Redis que le lab 21 injecte. Le job custom-SQL lui-même est vérifié sur Odoo_CloudRun, qui dispose d'une base de données pour l'exécuter ; rien ici n'a été mesuré sur SearXNG.

#### Pour aller plus loin {#explore-further-7}

- Aucun pour cette application.

#### Points de vigilance {#watch-out-for-7}

- N'activez pas `enable_custom_sql_scripts` ou `enable_nfs` ici pour faire des essais : aucun des deux n'a de cible sur laquelle agir, et la protection de la base de données ne protège pas ce module.

#### Rétablir {#revert-7}

Rien à annuler.

---

### Lab 10 — Cloud Armor & CDN (Groupe 10) {#lab-10--cloud-armor--cdn-group-10}

> **Objectif :** placer un équilibreur de charge HTTPS global (Global HTTPS Load Balancer) doté d'un WAF Cloud Armor et d'un CDN en amont du service, et prouver que le WAF bloque les attaques.

**Vous allez :** voir la protection CDN-sans-Armor se déclencher · provisionner l'équilibreur de charge, la règle (policy) et un certificat nip.io sans configuration · confirmer que la règle est associée et que le CDN est activé · observer une sonde XSS transformée en erreur 403 · voir l'URL directe `run.app` fermée.
**Durée :** 30 à 40 min (l'émission du certificat prend 10 à 30 min) · **Coût :** **oui** — les règles de transmission (forwarding rules), une IP globale et la règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun ; un domaine personnalisé est optionnel et nécessite le contrôle du DNS.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. Recommandé pour protéger SearXNG contre les abus ou les attaques par déni de service (DDoS). |
| `admin_ip_ranges` | `[]` | Yes | Plages d'adresses IP CIDR autorisées à contourner les restrictions réseau pour l'accès administrateur. |
| `application_domains` | `[]` | Yes | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (par ex. ['search.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |

#### Étape 1 — Configurer {#step-1--configure-8}

1. *(Vérification de garde.)* Soumettez `enable_cdn = true` seul : le plan échoue, car aucun équilibreur de charge n'est présent pour y associer le CDN.
2. Définissez :

```hcl
enable_cloud_armor = true
enable_cdn         = true
admin_ip_ranges    = ["203.0.113.0/24"]   # a SPECIFIC trusted range (documentation range here) — never 0.0.0.0/0
# application_domains = ["app.<your-domain>"]   # optional: then add a DNS A record to the LB IP
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Crée environ 17 ressources (~5-8 min). L'accès au service change, l'URL `run.app` est donc fermée.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
export LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
export LB_HOST="${LB_IP//./-}.nip.io"
echo "https://$LB_HOST"

# 1. Policy exists and 2. is ATTACHED to the backend; 3. CDN is on
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="yaml(securityPolicy,enableCDN)"                         # expect …/$SERVICE-waf-policy, enableCDN: true
# 4. Rules: admin allow at 100, WAF 1000–1003, rate-based ban at 2000, default allow last
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.match.config.srcIpRanges)"

# Certificate status (PROVISIONING until it is ACTIVE)
gcloud compute ssl-certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.status)"

# Through the LB (once the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"            # expect 200 (the search page)
curl -s "https://$LB_HOST/search?q=test&format=json" | head -c 200; echo   # JSON through the LB
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Testez ensuite le WAF. Prévoyez **5 à 10 minutes après l'apply** pour que les règles prennent effet :

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                        # expect 200
```

Une liste de résultats JSON passant par l'équilibreur de charge prouve toute la chaîne — Équilibreur de charge → Cloud Armor → NEG sans serveur → Cloud Run → SearXNG → moteurs en amont. Les sondes de santé (health checks) du backend ne sont pas prises en charge pour les NEG sans serveur, la réponse HTTP est donc le seul signal.

#### Pour aller plus loin {#explore-further-8}

- `curl -sI "http://$LB_HOST/"` renvoie une redirection vers `https://$LB_HOST/` avec conservation de l'hôte. Appeler l'application par son IP brute génère une erreur de non-correspondance de certificat ; utilisez toujours l'hôte nip.io.
- Derrière l'équilibreur de charge, `X-Forwarded-For` transporte l'adresse de l'appelant suivie de l'ajout propre de l'équilibreur de charge ; seules les entrées ajoutées par l'équilibreur de charge sont dignes de confiance. SearXNG n'a aucune route qui renvoie les en-têtes, ce n'est donc pas quelque chose que vous pouvez relire depuis l'application.
- Récupérez un élément statique deux fois (`curl -sI "https://$LB_HOST/static/themes/simple/img/searxng.png"`) et recherchez un en-tête `Age` pour observer la mise en cache par le CDN. Les résultats de recherche sont spécifiques à chaque requête et ne doivent pas être mis en cache ; le fait qu'un chemin donné soit mis en cache dépend des en-têtes envoyés par SearXNG, ce qui n'a pas été mesuré.
- Le WAF, le certificat nip.io et l'URL `run.app` fermée sont vérifiés sur App_CloudRun et Odoo_CloudRun ; rien ici n'a été mesuré sur SearXNG.

#### Points de vigilance {#watch-out-for-8}

- Ne conservez pas de requête vers l'URL directe `run.app` comme signal de santé : elle est fermée par conception dès que l'équilibreur de charge est activé.
- Le certificat d'un domaine personnalisé reste `PROVISIONING` tant que son enregistrement DNS A ne pointe pas vers `$LB_IP`.
- N'insérez jamais `0.0.0.0/0` dans `admin_ip_ranges` ; cela exempte tout le monde du WAF.
- La règle de blocage basée sur le taux compte les requêtes par IP client au niveau de l'équilibreur de charge, qui voit la véritable adresse du client. C'est un contrôle des abus plus grossier mais plus fiable pour un SearXNG public que le limiteur intégré à l'application sur Cloud Run (lab 21).

#### Rétablir {#revert-8}

```hcl
enable_cdn         = false
enable_cloud_armor = false
admin_ip_ranges    = []
```

L'équilibreur de charge, le certificat, l'adresse IP et la règle sont détruits et l'accès revient à votre valeur `ingress_settings` (`all`), ce qui rouvre l'URL `run.app`. Si vous avez utilisé un domaine personnalisé, supprimez vous-même son enregistrement DNS.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse à une application sans état, et observer exactement ce qui survit à une nouvelle révision.

**Vous allez :** créer un bucket et le monter · écrire un fichier via le point de montage et le relire après une révision forcée · constater que rien de ce que SearXNG écrit de manière autonome ne nécessite de persistance.
**Durée :** 20 min · **Coût :** faible · **Prérequis / configuration externe :** l'option CMEK crée un trousseau de clés et des clés KMS ; elle n'est pas mise en pratique ici.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Détermine si le module provisionne des buckets GCS. SearXNG est sans état et ne nécessite généralement pas de stockage persistant. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner. Utilisé uniquement lorsque create_cloud_storage est défini sur true. |
| `enable_nfs` | `false` | **Non** | Monte le partage NFS partagé (fourni par la VM NFS `Services_GCP`) dans le conteneur. SearXNG est sans état et ne nécessite pas NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. Nécessite l'environnement d'exécution de 2e génération (gen2). |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et attribue au compte de service GCS le rôle d'chiffreur/déchiffreur (encrypter/decrypter). |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement CMEK des images de conteneurs. |

Le module ne provisionne **aucun** bucket et **aucun** point de montage qui lui soit propre (`storage_buckets = []` et `gcs_volumes = []` dans la configuration partagée), de sorte que tout ce que vous listez ici constitue l'ensemble complet. SearXNG ne conserve rien sur disque entre les requêtes : ses paramètres proviennent de l'image et de l'environnement, et les préférences utilisateur résident dans les cookies du navigateur.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab", storage_class = "STANDARD" },
]
gcs_volumes = [
  # bucket_name empty = derived from storage_buckets entry "lab": gcs-<service>-lab
  { name = "lab", bucket_name = "", mount_path = "/mnt/lab", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-lab` et déploie une nouvelle révision avec le volume monté. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"          # expect gcs-$SERVICE-lab at /mnt/lab
```

Écrivez via le bucket, forcez une nouvelle révision, et relisez le fichier depuis le bucket du point de montage :

```bash
echo "written $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-lab/marker.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-lab/marker.txt"
```

L'objet est toujours présent après la nouvelle révision : le bucket se trouve en dehors du conteneur. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.) La création de buckets et les points de montage GCS Fuse sont vérifiés sur Odoo_CloudRun ; rien ici n'a été mesuré sur SearXNG.

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-lab" --format="value(default_kms_key)"`.
- `enable_nfs` (valeur par défaut `false`) monterait le partage NFS partagé sur `nfs_mount_path`. SearXNG n'y écrit jamais ; la seule utilité de ce partage pour ce module est que la même VM héberge également Redis (lab 21), et Redis n'a pas besoin du point de montage.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).
- Un point de montage ne permet pas de modifier la configuration de SearXNG : le point d'entrée régénère `settings.yml` à partir de la surcharge de l'image à chaque démarrage.

#### Rétablir {#revert-9}

```hcl
create_cloud_storage = false
storage_buckets      = []
gcs_volumes          = []
```

Cela supprime `gcs-$SERVICE-lab` ainsi que son contenu et retire le point de montage.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** confirmer à partir du service en cours d'exécution que SearXNG n'a pas de base de données, et comprendre le paramètre de base de données unique que le formulaire affiche toujours.

**Vous allez :** lire les variables de base de données et les volumes de la révision · lire ce que `database_password_length` ferait.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non utilisé par SearXNG. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur n'a absolument aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |

Le moteur est fixé à `NONE` par la configuration partagée, et le module ne monte pas le socket Cloud SQL (`enable_cloudsql_volume = false`). `database_password_length` dimensionne un mot de passe pour une base de données qui n'existe pas ; le modifier ne sert à rien ici. Les variables de nom de base de données, d'utilisateur et d'alias sont des variables d'annexe masquées ; les variables d'alias sont transmises mais n'ont aucune base de données à décrire. La rotation automatique des mots de passe du groupe du Lab 6 n'a rien à faire pivoter.

#### Étape 1 — Configurer {#step-1--configure-10}

Rien à configurer.

#### Étape 2 — Appliquer {#step-2--apply-10}

Aucun apply.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value', '<secret>') for e in s['containers'][0]['env'] if e['name'].startswith(('DB_','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
```

Attendu : aucune référence de secret `DB_PASSWORD` et aucun socket Cloud SQL parmi les volumes ; toutes les valeurs `DB_*` sont vides ou absentes ; `CLOUDRUN_SERVICE_URL` est la forme avec le numéro de projet de l'URL du service ; aucun secret de mot de passe de base de données dans la liste. Le chemin `database_type = "NONE"` est vérifié sur App_CloudRun.

#### Pour aller plus loin {#explore-further-10}

- SearXNG n'a pas besoin de connaître sa propre URL publique pour que l'API JSON fonctionne. Si vous voulez des liens absolus dans son HTML (par exemple derrière l'équilibreur de charge du Lab 10), SearXNG lit `SEARXNG_BASE_URL` ; définissez-le via `environment_variables` (Lab 6). Non mesuré ici.

#### Points de vigilance {#watch-out-for-10}

- Ne définissez pas `database_type` sur un moteur pour ce module ; la configuration partagée fixe `NONE` et SearXNG n'utiliserait jamais de base de données.

#### Rétablir {#revert-10}

Rien à annuler.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs Cloud Run ponctuels et périodiques aux côtés de SearXNG, dont un qui exerce son API JSON selon un planning.

**Vous allez :** ajouter une paire enchaînée de jobs d'initialisation · ajouter un job nocturne qui exécute une recherche via l'API JSON · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant le déploiement. SearXNG est sans état et ne nécessite aucun job d'initialisation. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run. (par ex. pour le préchauffage périodique du cache) |

Le module ne fournit **aucun** job d'initialisation propre, il n'y a donc rien à reformuler : ce que vous listez constitue l'ensemble complet.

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
  name = "search-probe", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -s -o /dev/null -w 'json search: %{http_code}\\n' \"$CLOUDRUN_SERVICE_URL/search?q=test&format=json\""]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Le job cron lit l'URL du service à partir de `CLOUDRUN_SERVICE_URL`, que le socle injecte dans le service ; si elle est absente de l'environnement du job, collez l'URL à la place de la variable.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-search-probe` ainsi que le déclencheur Cloud Scheduler, et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-search-probe-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-search-probe-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-search-probe\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                # json search: 200
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-second` s'achevant après `lab-first` ; le planificateur est `ENABLED` avec votre cron ; l'exécution manuelle journalise `json search: 200`. L'enchaînement des jobs et la planification par cron sont vérifiés sur Odoo_CloudRun ; le résultat de la sonde est *code uniquement* sur ce module.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Activez le limiteur (Lab 21) et exécutez à nouveau la sonde : un appel API sans en-têtes de navigateur est exactement ce que le limiteur est conçu pour brider, à moins que l'adresse de l'appelant ne figure dans `limiter_pass_ips`.

#### Points de vigilance {#watch-out-for-11}

- Chaque exécution de sonde est une recherche réelle répartie sur des moteurs publics. Maintenez une fréquence de planification espacée.
- Les jobs d'initialisation exécutent des conteneurs simples avec votre commande ; ils n'exécutent pas SearXNG.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes actives de SearXNG, choisir un chemin de santé qui fonctionne depuis l'extérieur de Cloud Run, et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter les sondes sur la révision · prouver quel chemin appartient au frontal (front end) · ajouter une alerte de volume de requêtes · comprendre pourquoi ce module ne peut pas obtenir de test de disponibilité significatif.
**Durée :** 20 min · **Coût :** faible (politique d'alerte) · **Prérequis :** `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. SearXNG démarre rapidement ; un délai initial court est suffisant. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Vérifie périodiquement si le conteneur SearXNG en cours d'exécution est sain. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Cloud Monitoring qui sonde périodiquement le service SearXNG. Utilisez un chemin que le GOOGLE FRONT END transmet : sur Cloud Run, le GFE interceptes /healthz et répond par sa propre erreur 404 avant que la requête n'atteigne le conteneur. Mesuré sur ce module — /healthz a renvoyé la page "Error 404 (Not Found)!!1" de Google sans en-tête server-timing, tandis que /stats, /config et un chemin inconnu ont tous atteint SearXNG et renvoyé ses propres pages. Les sondes de démarrage et de vivacité locales au conteneur peuvent conserver /healthz en toute sécurité, car elles contournent le GFE. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

`startup_probe` et `liveness_probe` sont les paramètres des sondes de vie : le wrapper les transmet à la configuration partagée, qui les applique à la révision. Toutes deux ont par défaut le protocole HTTP `/healthz`, auquel SearXNG répond à l'intérieur de l'instance.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
alert_policies = [{
  name               = "searxng-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée votre politique d'alerte et déploie une nouvelle révision pour la modification de la sonde. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"

# The front end owns /healthz; SearXNG's own pages pass through
for P in /healthz /zzz-not-a-route /stats; do
  printf '%s  ' "$P"; curl -s "$SERVICE_URL$P" | grep -o "<title>[^<]*</title>" | head -1
done
```

Attendu : la sonde de vivacité affiche `periodSeconds: 60` sur le chemin `/healthz` ; une politique `$SERVICE-searxng-request-volume` ; `/healthz` renvoie la page `Error 404 (Not Found)!!1` de Google tandis que le chemin inconnu renvoie la page 404 **de SearXNG** et `/stats` une page SearXNG. Cette division a été mesurée sur ce module lors de l'exécution de référence ; les sondes et les politiques d'alerte sont vérifiées sur Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-12}

- **Test de disponibilité (Uptime check).** `uptime_check_config` définit par défaut son chemin à `/`, ce qui est correct ici. Mais le socle crée un test de disponibilité uniquement pour un service qui maintient au moins une instance chaude, et ce wrapper fixe le minimum à zéro, donc `uptime_check_config = { enabled = true, ... }` ne crée **aucun** test sur ce module. C'est un choix délibéré du socle : un test effectué sur un service à mise à l'échelle à zéro (scale-to-zero) le signale soit comme indisponible pendant son sommeil, soit le maintient chaud et le facture comme toujours actif. Surveillez plutôt les erreurs de requête à l'aide d'une politique d'alerte.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte. La latence de recherche est dominée par le moteur amont le plus lent.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez jamais un test externe à Cloud Run vers `/healthz` ; il échouera indéfiniment face à un service sain.
- `startup_probe_config` et `health_check_config` sont des noms d'annexes masqués ici : le wrapper y transmet les deux mêmes variables de sonde, il n'y a donc rien de distinct à régler.

#### Rétablir {#revert-12}

```hcl
alert_policies = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** connecter SearXNG à Redis, lire le point de terminaison que le point d'entrée écrit dans ses paramètres et activer le limiteur de détection de bots avec une liste d'autorisation pour les appelants de confiance.

**Vous allez :** activer Redis et lire les variables injectées · trouver la ligne Valkey dans le journal du point d'entrée · activer le limiteur et observer le plan le refuser sans Redis · découvrir ce que le limiteur peut et ne peut pas distinguer sur Cloud Run.
**Durée :** 20 à 30 min · **Coût :** aucun (la machine virtuelle NFS partagée héberge également Redis) · **Prérequis / configuration externe :** un serveur NFS `Services_GCP` dans le projet, ou votre propre hôte Redis.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis pour la limitation de débit (rate limiting) et la détection de bots de SearXNG. Recommandé pour les déploiements publics afin de prévenir les abus. Si la valeur est true, configurez redis_host ou le module utilisera 127.0.0.1 par défaut. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est à vrai (par ex. '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laisse vide si Redis ne requiert pas d'authentification. Traité comme sensible. Définir une valeur MODIFIE également ce que le module socle injecte : tant qu'il est vide, le module socle injecte REDIS_URL (redis://host:port) ; une fois défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `enable_limiter` | `false` | Oui | Active le limiteur de détection de bots de SearXNG (limitation de débit et protection contre les abus). Nécessite enable_redis. Laissez à false pour une instance privée réservée aux API : le limiteur traite les appels JSON de serveur à serveur sans en-tête comme des bots et les bloque. Définissez sur true pour toute instance accessible depuis l'internet public, et exemptez vos appelants avec limiter_pass_ips. |
| `limiter_pass_ips` | `[]` | Oui | Plages CIDR source exemptées de la détection de bots du limiteur, pour les appelants de serveur à serveur de confiance tels que n8n. S'applique uniquement lorsque enable_limiter est à true ; tout ce qui n'est pas répertorié reste soumis à la limitation de débit. (par ex., ['10.0.0.0/8']) |
| `limiter_trusted_proxies` | `[]` | Oui | Plages CIDR de proxy inverse dont l'en-tête X-Forwarded-For doit être approuvé par le détecteur de bots lors de la résolution d'une IP client. Laissez vide à moins qu'un proxy sous votre contrôle ne se trouve devant le service : nommer une plage large permet à un appelant d'usurper une adresse source autorisée et de contourner entièrement limiter_pass_ips. (par ex., ['130.211.0.0/22']) |

Comment les pièces s'emboîtent, lu depuis le code :

- SearXNG lit son point de terminaison Redis (qu'il appelle Valkey) **uniquement** à partir de son fichier de configuration. Le point d'entrée prend donc `REDIS_URL`, réécrit le schéma en `valkey://`, ajoute `/0` si aucun numéro de base de données n'est fourni, et l'écrit dans `settings.yml` au démarrage.
- Avec `enable_redis = true` et sans mot de passe, le socle injecte `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL` pointant vers `redis_host`, ou vers la machine virtuelle NFS partagée lorsque `redis_host` est vide. Le wrapper définit également un `REDIS_URL` propre avec un repli (fallback) `127.0.0.1`, mais la valeur du socle est appliquée en dernier et l'emporte dès qu'un serveur NFS est découvert.
- Avec `redis_auth` défini, le socle cesse d'injecter `REDIS_URL`, et la configuration SearXNG partagée fournit à la place un `REDIS_URL` muni d'un mot de passe sous forme de référence Secret Manager. Cette URL est construite à partir de `redis_host` ou `127.0.0.1` — et **non** de l'adresse NFS — de sorte qu'un mot de passe nécessite un `redis_host` explicite.
- `enable_limiter` devient `SEARXNG_LIMITER` ; le point d'entrée l'écrit dans `settings.yml`, et refuse de démarrer (`FATAL: the limiter is enabled but REDIS_URL is unset`) si le limiteur est activé sans Redis. Le wrapper fait en outre échouer le **plan** lorsque `enable_limiter = true` et `enable_redis = false`.
- Lorsque le limiteur est activé, `limiter_pass_ips` et `limiter_trusted_proxies` sont écrits dans `limiter.toml` en tant que `pass_ip` et `trusted_proxies` ; `link_token` reste désactivé afin que les clients d'API ne soient pas forcés de passer par un aller-retour dans le navigateur.

#### Étape 1 — Configurer {#step-1--configure-13}

Soumettez d'abord le limiteur seul pour voir la protection :

```hcl
enable_limiter = true
enable_redis   = false
```

Ensuite, la combinaison fonctionnelle :

```hcl
enable_redis     = true
redis_host       = ""                 # empty: the shared NFS VM, which co-hosts Redis
enable_limiter   = true
limiter_pass_ips = ["10.0.0.0/8"]     # your trusted server-to-server callers
```

#### Étape 2 — Appliquer {#step-2--apply-13}

La première soumission échoue au stade du **plan** avec `enable_limiter = true requires enable_redis = true` ; rien ne change. La seconde crée une nouvelle révision (~2 min). `enable_redis` ne prend pas en charge les mises à jour sécurisées : le formulaire affiche un avertissement avant votre confirmation.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "REDIS|SEARXNG_LIMITER"
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="value(networkInterfaces[0].networkIP)"
curl -s -o /dev/null "$SERVICE_URL/"     # wake an instance so it logs its start-up
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep "searxng-rad-entrypoint"
```

Attendu : `REDIS_HOST` égal à l'IP de la machine virtuelle NFS, `REDIS_URL = redis://<that IP>:6379`, `SEARXNG_LIMITER = true`, `SEARXNG_LIMITER_PASS_IPS = 10.0.0.0/8` ; et deux lignes de point d'entrée, `valkey url set to valkey://<that IP>:6379/0` et `limiter ON; /etc/searxng/limiter.toml pass_ip =
["10.0.0.0/8"]`. L'injection Redis du socle est vérifiée sur App_CloudRun ; **le limiteur lui-même n'a jamais été testé en direct** sur ce module, considérez donc le comportement ci-dessous comme une prédiction du code et non comme un résultat mesuré.

#### Pour aller plus loin {#explore-further-13}

- **Ce que le limiteur peut identifier sur Cloud Run.** Le frontal de Cloud Run transmet la véritable adresse du client, mais uniquement en tant qu'entrée la plus à **droite** de `X-Forwarded-For` (il ajoute l'adresse et ne la remplace jamais) ; la connexion en elle-même provient toujours d'une adresse de liaison locale (link-local). Si `limiter_trusted_proxies` est vide, SearXNG utilise l'adresse de connexion, de sorte que chaque appelant lui apparaît identique et `limiter_pass_ips` ne peut pas correspondre à l'adresse d'un véritable appelant. Faire confiance à une plage de proxy amène SearXNG à lire `X-Forwarded-For`, mais les mesures effectuées dans ce dépôt ont montré qu'il prend l'entrée la plus à **gauche**, qui est contrôlée par l'appelant. Aucun de ces paramètres ne permet de limiter par client ou d'obtenir une liste d'autorisation fonctionnelle sur l'URL `run.app` directe. Pour une instance publique, préférez IAP (Lab 5) ou la règle de blocage basée sur le débit du répartiteur de charge (Lab 10).
- Avec un mot de passe : définissez `redis_auth` **et** un paramètre `redis_host` explicite, faites un apply, puis lisez `REDIS_URL` à nouveau — il s'agit désormais d'une référence secrète, et `REDIS_AUTH` apparaît également comme telle.

#### Points de vigilance {#watch-out-for-13}

- **Ne définissez jamais `limiter_trusted_proxies` sur une plage large** telle que `0.0.0.0/0` : cela indique au détecteur de bots de faire confiance à un en-tête `X-Forwarded-For` fourni par l'appelant, permettant ainsi à n'importe qui de revendiquer une adresse autorisée.
- Lorsque le limiteur est activé, les appels API sans en-tête (n8n et similaires) sont traités comme des bots, à moins que leur source ne corresponde à `limiter_pass_ips` — et sur Cloud Run, conformément à la note ci-dessus, ce ne sera pas le cas.
- `enable_redis = true` sans `redis_host` et sans serveur NFS détectable laisse le paramètre `redis://127.0.0.1:6379` du wrapper, sur lequel rien n'écoute sur Cloud Run ; ce module ne dispose pas de vérification au moment du plan pour ce cas de figure.

#### Rétablir {#revert-13}

```hcl
enable_limiter          = false
limiter_pass_ips        = []
limiter_trusted_proxies = []
enable_redis            = false
redis_host              = ""
redis_auth              = ""
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès au réseau VPC-SC. Découverte automatique si vide. |
| `vpc_sc_dry_run` | `true` | Yes | Lorsque cette option est activée, les violations de VPC-SC sont journalisées mais pas bloquées. Recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Découverte automatique si vide. |
| `enable_audit_logging` | `false` | **No** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge. Augmente le volume des logs et les coûts de stockage. |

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

- Lire un secret (`gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"`) et rechercher l'entrée DATA_READ correspondante dans Logs Explorer — elle n'existe qu'avec la journalisation d'audit activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.
- Un périmètre n'affecte pas les recherches sortantes de SearXNG vers les moteurs publics (il ne s'agit pas d'API Google) ; il régit les appels aux API Google telles que Secret Manager.
- La journalisation d'audit et le chemin d'exclusion VPC-SC sont vérifiés sur App_CloudRun.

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

2. **Mettez à l'échelle** en modifiant `max_instance_count` ainsi que les entrées de CPU/mémoire, puis en cliquant sur **Update** —
   le module gère la spécification du service, de sorte qu'une modification manuelle via `gcloud` serait annulée lors du
   prochain apply. Le minimum est fixé à zéro (Lab 4).

3. **Mettez à jour SearXNG** en modifiant `application_version` via **Update** ; une nouvelle image est buildée et une
   nouvelle révision est déployée (Lab 3). Ensuite, relancez la recherche JSON de la Tâche 2 — c'est le
   contrôle qui prouve que la surcharge RAD est toujours présente dans l'image.

4. **Inspect the secret and any jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~searxng" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   ```

   Il n'y a aucun job de base de données à relancer ni de base de données à sauvegarder.

5. **Attention aux quotas régionaux.** Le scale-to-zero signifie que ce service ne consomme aucun quota de CPU au repos. N'utilisez jamais
   `gcloud run services update --scaling=0`, qui fixe un service à zéro instance
   de manière permanente tout en signalant `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}


1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 \
     | grep -i -E "searxng-rad-entrypoint|ERROR|engine"     # start-up wiring and engine failures
   ```

   Filtre du Logs Explorer :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes,
   la latence des requêtes (P50/P95/P99), le nombre d'instances (qui tombe à zéro au repos) et l'utilisation du CPU / de la
   mémoire. Le module crée des stratégies d'alerte CPU et mémoire lorsque la surveillance est
   configurée (`support_users` ou `alert_policies`). Il n'y a **aucun test de disponibilité** sur ce module
   (Lab 14).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour le
   secret apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}


Des techniques durables pour les modes de défaillance que vous rencontrerez le plus probablement.

- **Révision non saine / service ne répondant pas :** inspectez la dernière révision et ses logs. Une
  ligne `FATAL: the limiter is enabled but REDIS_URL is unset` indique que le limiteur est actif
  sans Redis (Lab 21).
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **JSON API returns 403, HTML search works:** le service tourne avec l'image standard sans la
  redéfinition RAD — vérifiez que `container_image_source` est `custom` (Lab 4) et que le build le plus récent
  est bien arrivé sur la révision. Si le limiteur est activé, une erreur 403/429 peut également provenir du limiteur qui rejette un
  appelant sans en-tête (Lab 21).
- **`/healthz` returns Google's 404 from outside:** expected — Cloud Run's front end owns that
  path. Use `/`.
- **404 with no container logs on every path:** lisez le titre de la page — une 404 Google sur `/` signifie
  que la liaison d'appelant `allUsers` est manquante (`gcloud run services get-iam-policy "$SERVICE" …`) ;
  `404 Page not found` correspond au rejet de l'ingress interne (Lab 5).
- **Few or no results:** SearXNG dépend de moteurs publics, dont certains limitent le débit ou bloquent
  les adresses de centres de données ; les erreurs de moteur apparaissent dans le journal du service et sur la page des résultats. Vérifiez
  l'egress (Lab 5).
- **Search slow after a quiet period:** un démarrage à froid (cold start) ; le minimum est fixé à zéro.
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour lire le journal du build en échec.
- **403 / permission errors on start-up:** le compte de service d'exécution doit pouvoir lire
  `SEARXNG_SECRET` ; avec une barrière (fence) activée (Lab 2), seuls le compte dédié et
  `fence_administrators` le peuvent.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}


Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Delete supprime le service Cloud Run, le secret `SEARXNG_SECRET`, tous les buckets et jobs que vous avez ajoutés, ainsi que l'image. Il n'y a pas de base de données ni de données utilisateur à perdre. Les ressources gérées par **Services_GCP** (le VPC, le registre partagé, la VM NFS/Redis) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `40` | **No** (Non) | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à emprunter (impersonate) lors de l'appel des API GCP depuis des scripts shell. Requis pour les déploiements inter-projets où le runner Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants du runner. |
| `display_name` | `"SearXNG Search"` | Oui | Nom lisible de l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance (par exemple, 'SearXNG Search'). |
| `description` | see `variables.tf` | Oui | Brève description de l'objectif de l'application. Remplit la description du service Cloud Run (par exemple, 'SearXNG privacy-respecting metasearch engine'). |
| `container_port` | `8080` | Oui | Port TCP sur lequel SearXNG écoute à l'intérieur du conteneur. Valeur par défaut : 8080. |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy. SearXNG n'utilise pas de base de données — laissez à false. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage (pruning). Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. SearXNG n'utilise pas de base de données — cela doit rester 'NONE'. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, par conséquent cette valeur n'y a AUCUN effet — vérifié en conditions réelles : définir à 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Yes | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30) secondes. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `min_instance_count` | `0` | Oui | Instances maintenues actives (warm). `0` = réduction à zéro. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `startup_probe_config` | voir `variables.tf` | Yes | Porte d'accès avant qu'une instance ne reçoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Ajoutez des destinataires d'alertes et des libellés de coût, et exécutez SearXNG sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Application Identity | Épinglez `application_version` à une version de SearXNG et suivez la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime & Scaling | Dimensionnez le processeur/la mémoire et le plafond d'instances, comprenez pourquoi l'image doit rester `custom`, et répartissez le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôlez qui peut accéder à l'URL `run.app`, choisissez comment sortent les appels vers les moteurs de recherche, et ajoutez une authentification Google devant une application qui n'en a pas |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Backup & Maintenance | Découvrez pourquoi les paramètres de sauvegarde de base de données n'ont aucun effet ici, et ce qu'il y a à conserver à la place |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Custom Initialisation & SQL | Apprenez pourquoi le SQL personnalisé n'a rien à exécuter ici, et ce que sélectioniraient les paramètres de découverte NFS dans ce groupe |
| Lab 10 — Cloud Armor & CDN | Placer SearXNG derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN sur un nom d'hôte nip.io, et observer le blocage d'une sonde XSS |
| Lab 11 — Cloud Storage & NFS | Ajouter un bucket et un montage GCS Fuse à une application stateless, et observer ce qu'un changement de révision conserve et perd |
| Lab 12 — Database Backend | Confirmer depuis le service en cours d'exécution que SearXNG n'a pas de base de données, et comprendre le rôle du paramètre de base de données restant |
| Lab 13 — Jobs & Scheduled Tasks | Ajouter vos propres jobs d'initialisation enchaînés et un job planifié qui interroge l'API JSON de SearXNG |
| Lab 14 — Observability & Health | Lire les sondes en direct, identifier quel chemin de santé fonctionne depuis l'extérieur de Cloud Run, et ajouter une alerte sur le volume de requêtes |
| Lab 21 — Redis Cache | Connecter SearXNG à Redis, lire l'endpoint Valkey écrit par le wrapper, et activer le limiteur de détection de bots |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
