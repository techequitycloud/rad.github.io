---
title: "DokuWiki sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez DokuWiki sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/DokuWiki_CloudRun.md @ ce7fdd13 sha256:f1cc8647af09 -->

# DokuWiki sur Cloud Run — Guide de lab {#dokuwiki-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/DokuWiki_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 25 à 35 minutes, dont la plus grande partie d'attente pour le premier
apply ; chaque lab thématique 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 6 à 7 heures.

DokuWiki est un wiki open-source qui ne nécessite **pas de base de données** : chaque page est un fichier texte et la sécurité des modifications repose sur des fichiers de verrouillage écrits à côté des pages. Le module **DokuWiki on Cloud Run** le déploie en tant que service Cloud Run v2 unique (gen2) exécutant Apache sur le port 8080. L'image conserve l'ensemble du wiki — pages, médias, utilisateurs et configuration — sous `/storage`, et le module y monte le bucket Cloud Storage `gcs-$SERVICE-data` avec GCS Fuse. Le service passe à zéro lorsqu'il est inactif (`min_instance_count` est fixé à 0) et n'exécute jamais plus d'une seule instance (`max_instance_count = 1`), car les fichiers de verrouillage qui empêchent deux modifications simultanées ne fonctionnent pas entre plusieurs instances sur le stockage d'objets. Il s'agit d'un wrapper léger : les éléments spécifiques à DokuWiki (une image légère construite `FROM dokuwiki/dokuwiki`, épinglée à la version `2024-02-06b` quand `application_version` est `latest` ; un point d'entrée qui s'assure que `/storage` existe, crée l'administrateur d'un nouveau wiki, puis passe le relais à celui de l'image ; le port, le montage des données et les sondes) proviennent de la configuration d'application DokuWiki partagée. Il crée un secret (le mot de passe administrateur), aucun job d'initialisation et pas de Redis. Tout le reste — réseau, identité, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non de DokuWiki en soi. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez un socle de base avec les valeurs par défaut et vérifiez-le, y compris la première connexion. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configuration → apply → vérification → exploration → retour arrière. Les groupes de bases de données et de SQL personnalisé n'ont aucune action à effectuer car il n'y a pas de base de données ; leurs labs expliquent pourquoi et présentent les sécurités. Le groupe de sauvegarde copie le bucket du wiki au lieu d'une base de données.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer DokuWiki avec les valeurs par défaut, se connecter en tant que `admin` et trouver toutes les ressources qu'il a créées | 25–35 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des étiquettes de coût, et exécuter DokuWiki sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Augmenter `application_version`, tracer la nouvelle image et la révision qu'elle produit, et voir quels champs de nommage n'ont aucun effet ici | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, comprendre pourquoi DokuWiki s'exécute sur une seule instance qui passe à zéro, et décider quand le CPU toujours alloué vaut la peine d'être payé | 20–30 min | Uniquement si vous activez le CPU toujours alloué | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et ajouter la connexion Google en amont du wiki | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Découvrir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, comprendre l'effet d'un import ici, et sauvegarder vous-même le bucket du wiki | 15–20 min | Faible | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Observer le plan refuser du SQL personnalisé sur une application sans base de données, et comprendre ce que feraient les paramètres de découverte NFS de ce groupe | 10 à 15 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF Cloud Armor et un CDN en amont du wiki, et observer le blocage d'une sonde XSS | 30–40 min | **Oui** (équilibreur de charge, règle) | Aucun (domaine personnalisé optionnel : nécessite un DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un second montage GCS Fuse sans perdre le montage du wiki, et prouver qu'une page survit à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer depuis le service en cours d'exécution que DokuWiki n'a pas de base de données, et voir quels paramètres de ce groupe n'ont aucun effet | 10 min | Non | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter vos propres jobs d'initialisation chaînés et un job planifié qui rapporte la taille du wiki depuis son bucket | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de DokuWiki, comprendre pourquoi un test de disponibilité ne peut pas être créé sur ce module, et ajouter une politique d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecterait, et pourquoi DokuWiki laisse Redis désactivé | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer DokuWiki sur Cloud Run depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser toutes les ressources provisionnées par le module — y compris le bucket qui contient l'intégralité du wiki.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant le service, le job, le bucket ou la politique déployés.
- Expliquer pourquoi cette application s'exécute avec au maximum une seule instance, et ce que coûte le passage à zéro.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même
  au préalable — la plateforme détecte automatiquement s'il existe déjà dans le
  projet cible et, sinon, le provisionne avant ce module (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Un accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple `dokuwikidemo1a2b3c4d`) et les ressources associées à l'application en découlant : le bucket du wiki est `gcs-$SERVICE-data`. La tâche 1 définit `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **DokuWiki (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme build l'image avec Cloud Build (`FROM dokuwiki/dokuwiki:2024-02-06b`), crée
   le bucket `data` et démarre le service avec ce bucket monté sur `/storage`. Il n'y a
   pas de base de données ni de job d'initialisation, si bien qu'un premier déploiement consiste principalement en un build d'image :
   comptez environ **10 à 20 minutes**, voire plus si `Services_GCP` doit être provisionné au préalable.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~dokuwiki" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

   Attendez-vous à deux buckets : `gcs-$SERVICE-data` (le wiki) et `gcs-$SERVICE-backups` (créé par le
   socle pour chaque déploiement ; la sauvegarde nocturne des fichiers copie le bucket du wiki dedans).

La configuration de base par défaut : 1 vCPU / 512 MiB, passage à zéro en cas d'inactivité et **jamais plus d'une
instance** (`min_instance_count` fixé à 0, `max_instance_count = 1`), facturation du CPU basée sur les requêtes
(`cpu_always_allocated = false`), gen2, trafic entrant public (`ingress_settings = "all"`), pas de NFS, pas de
Redis, pas de Cloud SQL et `gcs-$SERVICE-data` monté sur `/storage`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 200
   ```

   `/` est le chemin appelé à la fois par le démarrage et par la sonde de vivacité. La première requête après une
   période d'inactivité attend un démarrage à froid. *Le service servant une page issue du bucket a été observé lors du référentiel du 10-09-2026.*

2. **Connectez-vous en tant qu'administrateur.** Le module a créé l'utilisateur `admin` avant que le wiki ne soit
   accessible, de sorte que `/install.php` n'est pas nécessaire. Lisez le mot de passe généré (le nom du secret
   correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~dokuwiki AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur, choisissez **Log In**, connectez-vous en tant que `admin` avec ce mot de passe, et
   modifiez-le dans le profil utilisateur. Le compte est enregistré dans `/storage` ; le secret conserve l'ancienne
   valeur. Tout le monde peut lire le wiki, les utilisateurs connectés peuvent écrire, et les visiteurs ne peuvent pas s'inscrire
   eux-mêmes.

3. **Trouvez le wiki dans le bucket.** Étant donné que `/storage` est le bucket monté, ce que DokuWiki écrit
   est visible depuis l'extérieur du conteneur :

   ```bash
   gcloud storage ls "gs://gcs-$SERVICE-data/"
   gcloud storage ls "gs://gcs-$SERVICE-data/data/pages/"     # the wiki's pages, one .txt per page
   ```

4. Vérifiez ce que le module a communiqué au conteneur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print('port', c['ports'][0]['containerPort']); print([m['mountPath'] for m in c.get('volumeMounts',[])]); \
   print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k or 'environment' in k})"
   ```

   Attendu : port `8080` ; `/storage` parmi les points de montage ; `maxScale` `1`, pas de `minScale` (ou `0`),
   `cpu-throttling` `true`, environnement d'exécution gen2.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> DokuWiki sous son propre compte de service à moindre privilège au sein d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "docs" } # lowercase keys/values
dedicated_service_account_id = "dokuwiki-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: dokuwiki-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~dokuwiki-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# DokuWiki still works under the new identity (the wiki's bucket is reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-data" --format=json | grep -c "dokuwiki-lab-sa@"   # expect 1 or more
```

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. La vérification spécifique à l'application est la dernière ligne : la nouvelle identité doit être capable de lire
et d'écrire dans le bucket du wiki, sinon DokuWiki démarre avec un wiki neuf et vide.

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Le seul secret propre à cette application est le mot de passe administrateur. L'autre attribution de privilèges par application à examiner
  est celle sur le bucket du wiki (la dernière commande ci-dessus).
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; faites-le
  pendant une période calme. Le vider remet DokuWiki sur le compte partagé.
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

> **Objectif :** modifier la version de DokuWiki construite, suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision, et savoir quels champs de nommage ne font rien.

**Vous allez :** incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer · comprendre pourquoi le nom d'affichage et la description ne figurent pas sur ce formulaire.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"dokuwiki"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace (par exemple, 'dokuwiki'). |
| `application_version` | `"latest"` | Oui | Tag de version DokuWiki appliqué au conteneur et utilisé pour le suivi des déploiements. 'latest' résout vers un tag de version daté, épinglé et connu comme valide au moment du build (via l'argument de build spécifique à l'application DOKUWIKI_VERSION) (par exemple, 'latest', '2024-02-06b'). |

`application_version` atteint le Dockerfile en tant qu'argument de build `DOKUWIKI_VERSION` ; `latest` est
traduit par le tag `2024-02-06b` épinglé pour le build, de sorte qu'un tag amont daté sélectionne bel et bien la
version. Les champs du nom d'affichage et de la description appartiennent au groupe 0 (Annexe) et **ne font rien ici** :
`main.tf` ne les transmet pas et la configuration de DokuWiki n'en définit aucun, de sorte que les valeurs de
repli du socle (`Cloud Run Application`, une description vide) sont utilisées quel que soit leur contenu.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "2024-02-06b"   # was "latest" — the same release under an honest tag; a new tag forces a build
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** avec le mode avancé. Le changement de version lance Cloud Build (~3 à 5 min) et crée une nouvelle révision. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/dokuwiki:2024-02-06b (or its @sha256 digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Les pages que vous avez créées se trouvent toujours sur `$SERVICE_URL/` — le wiki réside dans le bucket, pas dans la
révision. *Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et réappliquez : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute à partir du tag. Lisez plutôt le **digest** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service et un bucket flambant neufs et détruit les anciens — or l'ancien bucket contient l'intégralité de votre wiki.
- Copiez le bucket (Lab 7) avant de passer à une version plus récente de DokuWiki.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Laisser `application_version = "2024-02-06b"` est sans conséquence (c'est la version que `latest` builde) ; le rétablir à `latest` déclenche un nouveau build.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner DokuWiki, comprendre pourquoi il s'exécute avec au maximum une instance et passe à zéro, et décider quand il est rentable de payer pour un CPU toujours alloué.

**Vous allez :** augmenter le CPU et la mémoire · relire les paramètres de mise à l'échelle et de facturation · chronométrer un démarrage à froid (cold start) · comprendre pourquoi une deuxième instance n'est pas sûre.
**Durée :** 20 à 30 min · **Coût :** aucun, sauf si vous activez le CPU toujours alloué · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur DokuWiki. |
| `container_image_source` | `"custom"` | **No** | Détermine l'origine de l'image de conteneur. DokuWiki est fourni sous forme de build CUSTOM léger (FROM dokuwiki/dokuwiki) afin que le tag de version puisse être épinglé via l'ARG de build DOKUWIKI_VERSION spécifique à l'application ; gardez 'custom'. (ex. : 'prebuilt' ou 'custom') |
| `container_image` | `""` | Yes | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image DokuWiki par défaut. À remplacer lors du déploiement d'une image personnalisée ou mise en miroir. (ex. : 'us-docker.pkg.dev/my-project/my-repo/dokuwiki:latest') |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur. Cloud Run Gen2 avec un CPU toujours actif nécessite au moins 1 CPU ; augmentez pour un trafic plus important. (ex. : '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. DokuWiki nécessite au moins 256Mi ; 512Mi est recommandé. (ex. : '512Mi', '1Gi') |
| `cpu_always_allocated` | `false` | Yes | Si défini sur true, le CPU est alloué à tout moment (cpu_idle=false, facturation basée sur les instances). Défini par défaut sur false (facturation basée sur les requêtes) : DokuWiki est un wiki de fichiers plats de type requête/réponse sans travail d'arrière-plan en cours de processus, de sorte que le CPU n'est nécessaire que lors du traitement d'une requête. |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `60` | Yes | Durée maximale en secondes autorisée par Cloud Run pour qu'une seule requête se termine avant de renvoyer un délai d'attente (timeout) 504. Plage valide : 0 à 3 600. (ex. : 60) |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances Cloud Run. DOIT rester à 1 : DokuWiki est un wiki à fichiers plats dont la sécurité des modifications dépend de fichiers .lock, et chaque instance monte le MÊME compartiment (bucket) GCS FUSE sur /storage. Le stockage réseau ne peut pas fournir la primitive de verrouillage supposée par ces fichiers .lock, de sorte que des instances simultanées se concurrenceraient pour l'écriture des pages. Il ne s'agit pas d'un paramètre de capacité de recherche ou de coût — comparez avec Kavita, qui n'est sûr sur le même stockage que parce qu'il fixe min = max = 1. Dimensionnez plutôt verticalement (cpu_limit / memory_limit). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. Non utilisé par DokuWiki. |

`cpu_limit` et `memory_limit` sont les propres variables de ce module : la configuration partagée les convertit en limites de ressources du conteneur (le `container_resources` de la fondation dans l'annexe n'est pas lu par ce wrapper). `max_instance_count` transite via la configuration partagée ; `cpu_always_allocated`, `execution_environment`, `timeout_seconds` et `traffic_split` sont transférés directement à la fondation. **`min_instance_count` ne figure pas sur ce formulaire** (il s'agit du groupe 0) et le wrapper le fixe à 0, de sorte que le service passe toujours à zéro en cas d'inactivité. Deux descriptions ci-dessus sont du texte hérité : DokuWiki n'a pas d'interface gRPC (conservez `container_protocol = "http1"`).

**Pourquoi une seule instance.** DokuWiki conserve les verrous de modification sous forme de fichiers à côté des pages. Sur GCS Fuse, ces fichiers ne peuvent pas empêcher deux instances de modifier la même page, le module définit donc `max_instance_count = 1`. C'était 3 jusqu'à ce que la version de référence (baseline) du 2026-09-10 identifie le risque et le corrige.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster search indexing and large page renders
memory_limit         = "1Gi"
cpu_always_allocated = true      # see below — rarely worth it for DokuWiki
timeout_seconds      = 300       # large media uploads
service_labels       = { tier = "docs" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 1Gi`, `maxScale: '1'`, pas de `minScale` (zéro), `cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 300`, ainsi que votre label et votre annotation. *Vérifié sur `App_CloudRun`*, qui appelle le même code de la fondation ; cette étape n'a pas été réexécutée sur ce module. *`maxScale = 1` sur ce service a été observé dans la version de référence (baseline) du 2026-09-10.*

Chronométrez maintenant un démarrage à froid (cold start) : laissez le service tranquille pendant environ 20 minutes, puis

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

La première requête après la période d'inactivité attend qu'une instance démarre et monte le compartiment (bucket) ; la suivante est rapide. Cette attente est le prix de la mise à l'échelle à zéro (scale-to-zero), et ce module ne vous permet pas de la supprimer.

#### Pour aller plus loin {#explore-further-2}

- **Le CPU toujours alloué en vaut-il la peine ?** DokuWiki effectue son travail tout en répondant aux requêtes, ainsi qu'à de petites tâches de maintenance (mises à jour d'index) qu'il déclenche à partir des consultations de pages. Il n'a pas de boucle d'arrière-plan propre, donc `cpu_always_allocated = true` n'apporte pratiquement rien — et comme l'instance passe toujours à zéro, cela ne maintient pas non plus le wiki chaud. *Déduit de l'application, non mesuré.*
- **Répartition du trafic** (à lire, ne pas exécuter sur un wiki auquel vous tenez). `traffic_split` maintient deux révisions actives en même temps, ce qui signifie deux instances écrivant dans le même compartiment (bucket) — exactement ce pour quoi `max_instance_count = 1` existe.

#### Points de vigilance {#watch-out-for-2}

- **Conservez `max_instance_count = 1`.**
- Lors de chaque déploiement (rollout), Cloud Run exécute brièvement l'ancienne et la nouvelle révision côte à côte. Évitez de modifier des pages pendant qu'une mise à jour s'applique.
- `container_port` (groupe 0) doit rester sur 8080 — Apache dans l'image écoute sur ce port et les sondes l'appellent.
- `memory_limit` en dessous de 512Mi est rejeté par Cloud Run gen2, et `cpu_limit` en dessous de 1 vCPU nécessite un CPU basé sur les requêtes (`cpu_always_allocated = false`).
- Avec `min_instance_count` fixé à 0, le test de disponibilité (uptime check) du lab 14 ne pourra jamais être créé.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
cpu_always_allocated = false
timeout_seconds      = 60
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (rollback) crée une révision de plus et arrête la facturation toujours allouée.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de DokuWiki et exiger une connexion Google avant quiconque n'accède au wiki.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'all' pour l'internet public, 'internal' pour un accès exclusif au VPC, ou 'internal-and-cloud-load-balancing' en présence d'un équilibreur de charge en amont. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est routé via le réseau VPC. Utilisez 'ALL_TRAFFIC' ou 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy pour exiger une authentification d'identité Google avant d'accéder à DokuWiki. Recommandé pour les déploiements internes ou réservés à l'organisation. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |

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
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite de nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200. *Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : un appel non authentifié vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède au wiki.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invocateur et aucun `allUsers`.
- **Filets de sécurité, sans marque :** configurez `enable_iap = true` sans aucun utilisateur, ou dans un projet dépourvu d'écran de consentement. Le plan échoue avant toute modification. C'est délibéré : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait le wiki joignable par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de DokuWiki (gestionnaire d'extensions, vérifications de mises à jour, e-mails si configurés) par Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant (ingress) interne ; page `Error 404 (Not Found)!!1` de Google = autorisation d'invocateur manquante. DokuWiki répond aux pages inconnues avec sa propre vue « ce sujet n'existe pas », et non avec une page 404.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une étape de connexion en amont de DokuWiki ; les comptes et règles d'accès propres à DokuWiki continuent de s'appliquer en aval. Avec `ingress_settings = "all"` et sans IAP, le service accorde à `allUsers` le rôle d'invocateur, de sorte que toute page laissée ouverte par votre politique d'accès est accessible à tous (par défaut, tout le monde peut lire).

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
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte brut supplémentaires injectées dans la révision Cloud Run au moment de l'exécution. DokuWiki n'en requiert aucune par défaut (ses paramètres se trouvent dans le répertoire de données /storage) ; utilisez ce champ pour toute substitution d'image dokuwiki/dokuwiki supplémentaire. (ex. : &#123; PHP_MEMORY_LIMIT = "256M" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (ex. : &#123; EXTRA_SECRET = "my-dokuwiki-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Nombre de secondes à attendre après la création d'un secret avant de continuer. Permet d'attendre la fin de la réplication globale de Secret Manager. Plage valide : 0–300. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (ex. : '2592000s' pour 30 jours). |
| `enable_auto_password_rotation` | `false` | Yes | Déploie un job automatisé de rotation des mots de passe. Non applicable à DokuWiki — laissez à false. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation de secret avant de redémarrer le service. (ex. : 90) |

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

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe lab-api-key --project="$PROJECT" --format="yaml(rotation,topics)"` (sur un secret géré par le module). Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification ; aucune valeur n'est mise en rotation.
- `enable_auto_password_rotation` et `rotation_propagation_delay_sec` (dans ce groupe) agissent sur un mot de passe de base de données. DokuWiki n'en a pas, et `enable_auto_password_rotation = true` est refusé au moment du plan (`requires database_type to be set to a valid database engine`).
- DokuWiki tire ses paramètres de fichiers situés sous `/storage`, modifiés dans ses pages d'administration, et non de variables d'environnement ; les variables que vous ajoutez ici atteignent le conteneur, mais DokuWiki ne les lit pas, sauf si un plugin le fait. Ne définissez pas `DOKUWIKI_DATA_DIR` : le point d'entrée du wrapper ne le lit que pour créer le répertoire, et le compartiment est monté sur `/storage`.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre le rôle de ce groupe pour une application sans base de données, découvrir l'effet d'une importation de sauvegarde ici, et réaliser soi-même une copie datée du wiki DokuWiki.

**Vous allez :** trouver le job de sauvegarde de fichiers et son planificateur · comprendre l'action d'une importation de sauvegarde sur ce site · copier le compartiment du wiki vers une sauvegarde datée.
**Durée :** 15–20 min · **Coût :** faible (une copie du compartiment) · **Prérequis / configuration externe :**
aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour les jobs de sauvegarde automatisés. DokuWiki est sans état ; ce planning ne s'applique que si les sauvegardes sont configurées séparément. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le compartiment GCS de sauvegarde. |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'importation ponctuel lors du déploiement. Généralement non utilisé pour DokuWiki. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'importation de sauvegarde. Utilisez 'gcs' ou 'gdrive'. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'identifiant de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. (ex. : 'sql', 'tar', 'gz') |

Ce que cela fait ici, d'après le code :

- Avec `database_type = "NONE"`, le socle ne trouve aucune base de données Cloud SQL et ne crée donc aucun
  job `db-export`. Comme ce site dispose de son propre compartiment, il crée à la place le job
  `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à
  `backup_schedule` (par défaut, tous les soirs à 02:00 UTC). Le job copie les fichiers de
  `gcs-$SERVICE-data` vers `files/data/` du compartiment `gcs-$SERVICE-backups` : une copie unique maintenue
  à jour. Un site sans dossier sur le disque partagé ne génère aucune archive `backups/backup-<time>.tar.gz`,
  mais uniquement cette copie. `backup_retention_days` n'a rien à supprimer sur ce site : le job de
  sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site ne comportant que des compartiments n'en a pas ; la copie en cours d'exécution dans `files/` n'est jamais purgée.
- `enable_backup_import = true` n'est pas refusé au moment du plan sur ce module : `DokuWiki_CloudRun`
  ne transmet pas `database_type`, de sorte que les gardes de plan du socle voient sa valeur par défaut (`POSTGRES`).
  L'étape 2 indique ce qu'il fait ici. `backup_source` et `backup_format` sont lus uniquement par
  un import. Pour la même raison, le plan ne refuse pas `backup_source = "gdrive"` sur ce
  module ; aucun job d'import de fichiers n'est alors créé, et ce que fait l'update à la place n'a pas été vérifié.
- `backup_uri` n'est pas transmis par le wrapper et ne fait rien.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à changer : la sauvegarde des fichiers est activée avec les valeurs par défaut. Ne soumettez pas
`enable_backup_import = true` sur ce site en cours d'exécution. Cette étape le soumettait auparavant pour illustrer un garde de plan ;
ce garde ne se déclenche pas sur ce module (voir ci-dessus).

#### Étape 2 — Appliquer {#step-2--apply-5}

Aucune mise à jour n'est nécessaire. À titre de référence, ce que fait `enable_backup_import = true` ici : le plan
ne le refuse pas, et la mise à jour crée le job `$SERVICE-files-import` et l'exécute
(avec `backup_source = "gcs"`, la valeur par défaut ; `backup_file` peut rester tel quel, car un site ne comportant
que des buckets n'a pas d'archive). Le job recopie le bucket du wiki depuis `files/data/` du
bucket de sauvegardes, et ce uniquement lorsque le bucket ne contient aucun fichier. Le bucket de ce site en cours d'exécution contient le
wiki, le job s'arrête donc avec l'erreur *« ERROR: bucket … already holds files. Files that are there are
never replaced. Nothing has been changed. »* (ou, tant qu'aucune sauvegarde n'a encore été exécutée, avec *« … holds no
copy of a bucket of this site, so there is nothing to restore. »*) et la mise à jour échoue.
Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` du
bucket de sauvegardes de l'ancien site dans le nouveau
(`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec
`deploy_application = true` et `enable_backup_import = true` ; consultez *A site that has only buckets*
dans le [guide App_CloudRun](../modules/App_CloudRun.md).

#### Étape 3 — Vérifier {#step-3--verify-5}

*Lu à partir du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; la sauvegarde des fichiers et l'import n'ont pas été exécutés sur ce module.*

```bash
# The files backup job and its scheduler
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (and no …-db-export job)
gcloud storage ls "gs://gcs-$SERVICE-backups/files/data/"   # the copy, after the job's first run
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Prenez maintenant une copie datée qui vous est propre du bucket du wiki :

```bash
STAMP=$(date -u +%Y%m%d-%H%M)
gcloud storage buckets create "gs://$SERVICE-backup-$STAMP" --project="$PROJECT" --location="$REGION"
gcloud storage cp -r "gs://gcs-$SERVICE-data/*" "gs://$SERVICE-backup-$STAMP/"
gcloud storage ls "gs://$SERVICE-backup-$STAMP/"          # data/, conf/ and the rest of /storage
```

Le job de sauvegarde des fichiers fait partie du code du socle (`App_CloudRun/files_backup.tf`). Le fait qu'il existe avec
`database_type = "NONE"` relève du *code uniquement* sur ce module — lisez les deux commandes de liste ci-dessus plutôt
que de vous fier à cette phrase.

#### Pour aller plus loin {#explore-further-5}

- **Restaurer une seule page.** Supprimez une page de test dans le wiki, puis recopiez son `.txt` depuis votre bucket de sauvegarde
  vers `gs://gcs-$SERVICE-data/data/pages/` pendant que personne ne modifie le contenu. Avec le cache de statistiques, la
  page réapparaît en une minute environ, ou immédiatement sur une nouvelle instance.

#### Points de vigilance {#watch-out-for-5}

- Une restauration par copie de fichiers sous une instance en cours d'exécution peut entrer en conflit avec une modification en cours. Effectuez-la lorsque personne ne modifie le contenu.
- Supprimer le déploiement supprime `gcs-$SERVICE-data` ainsi que tout son contenu (`force_destroy`).
  Votre bucket de sauvegarde vous appartient et n'est pas supprimé avec lui.

#### Rétablir {#revert-5}

Aucun paramètre n'a été modifié. Supprimez le bucket de sauvegarde lorsque vous n'en avez plus besoin :
`gcloud storage rm -r "gs://$SERVICE-backup-$STAMP"`.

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.
- Les environnements (stages) Cloud Deploy sont des services distincts dotés de leurs propres buckets ; chaque environnement constituerait un wiki séparé et
  vide. *Code uniquement sur DokuWiki.*

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** voir le plan refuser du SQL personnalisé sur une app sans base de données, et comprendre les
> deux paramètres de découverte NFS qui partagent ce groupe.

**Vous allez :** soumettre une configuration SQL personnalisé et lire l'erreur du plan · lire ce que les paramètres de découverte NFS sélectionneraient si vous activiez le NFS.
**Temps :** 10–15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à DokuWiki (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL. Non applicable à DokuWiki. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin au sein du bucket GCS pour les scripts SQL. Non applicable à DokuWiki. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL en tant qu'utilisateur root. Non applicable à DokuWiki. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`nfs_instance_name` et `nfs_instance_base_name` sont transmis au socle mais n'ont d'importance
que lorsque `enable_nfs = true` (Lab 11), que ce module laisse désactivé : DokuWiki conserve son wiki dans le
bucket `data`, et non sur NFS. Lorsque NFS est activé, un `nfs_instance_name` vide
découvre automatiquement le serveur NFS partagé que fournit `Services_GCP` ; un nom épingle une VM spécifique ; et `nfs_instance_base_name` nomme
la VM que le socle crée lui-même uniquement dans le cadre d'un déploiement autonome sans `Services_GCP`.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-data"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. La mise à jour échoue au stade du **plan** avec `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# expect nothing: no custom-SQL job was created
```

Le garde fait partie du code du socle (`App_CloudRun/validation.tf`) ; le job de requêtes SQL personnalisées lui-même est
vérifié sur `Odoo_CloudRun`, qui dispose d'une base de données sur laquelle l'exécuter.

#### Pour aller plus loin {#explore-further-7}

- Voir quel serveur NFS un `nfs_instance_name` vide sélectionnerait :
  `gcloud compute instances list --project="$PROJECT" --filter="name~nfs"`.

#### Points de vigilance {#watch-out-for-7}

- N'activez pas `enable_nfs` pour « rendre le wiki persistant » : il l'est déjà, dans le bucket, et un
  partage NFS à la valeur par défaut `/mnt/nfs` correspond à un chemin sur lequel DokuWiki n'écrit jamais.

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor & CDN (Groupe 10) {#lab-10--cloud-armor--cdn-group-10}

> **Objectif :** placer un équilibreur de charge HTTPS global (Global HTTPS Load Balancer) doté d'un WAF Cloud Armor et d'un CDN en amont du service, et prouver que le WAF bloque les attaques.

**Vous allez :** voir la protection CDN-sans-Armor se déclencher · provisionner l'équilibreur de charge, la règle (policy) et un certificat nip.io sans configuration · confirmer que la règle est associée et que le CDN est activé · observer une sonde XSS transformée en erreur 403 · voir l'URL directe `run.app` fermée.
**Durée :** 30 à 40 min (l'émission du certificat prend 10 à 30 min) · **Coût :** **oui** — les règles de transmission (forwarding rules), une IP globale et la règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun ; un domaine personnalisé est optionnel et nécessite le contrôle du DNS.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). Recommandé pour protéger DokuWiki contre les abus ou les attaques DDoS. |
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
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"         # expect 200 (the wiki start page)
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Testez ensuite le WAF. Prévoyez **5 à 10 minutes après l'apply** pour que les règles prennent effet :

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                        # expect 200
```

Un code 200 renvoyant la page d'accueil du wiki via l'équilibreur de charge prouve que toute la chaîne fonctionne — équilibreur de charge → Cloud Armor → NEG sans serveur → Cloud Run → le bucket. Les sondes de santé de backend ne sont pas prises en charge pour les NEG sans serveur ; la réponse HTTP constitue donc le seul signal. *Vérifié sur `App_CloudRun`*, qui fait appel au même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

#### Pour aller plus loin {#explore-further-8}

- `curl -sI "http://$LB_HOST/"` renvoie une redirection vers `https://$LB_HOST/` avec conservation de l'hôte. Appeler l'application par son IP brute génère une erreur de non-correspondance de certificat ; utilisez toujours l'hôte nip.io.
- DokuWiki construit ses liens à partir de l'hôte sur lequel il est appelé ; les pages servies via `$LB_HOST` pointent ainsi vers `$LB_HOST`. *Comportement propre à DokuWiki, non testé ici.*
- Récupérez un fichier statique deux fois (par exemple `https://$LB_HOST/lib/tpl/dokuwiki/images/logo.png`) et recherchez un en-tête `Age` pour vérifier la mise en cache par le CDN ; les pages du wiki sont quant à elles dynamiques.

#### Points de vigilance {#watch-out-for-8}

- Ne conservez pas de requête vers l'URL directe `run.app` comme signal de santé : elle est fermée par conception dès que l'équilibreur de charge est activé.
- Le certificat d'un domaine personnalisé reste `PROVISIONING` tant que son enregistrement DNS A ne pointe pas vers `$LB_IP`.
- N'insérez jamais `0.0.0.0/0` dans `admin_ip_ranges` ; cela exempte tout le monde du WAF.

#### Rétablir {#revert-8}

```hcl
enable_cdn         = false
enable_cloud_armor = false
admin_ip_ranges    = []
```

L'équilibreur de charge, le certificat, l'adresse IP et la règle sont détruits et l'accès revient à votre valeur `ingress_settings` (`all`), ce qui rouvre l'URL `run.app`. Si vous avez utilisé un domaine personnalisé, supprimez vous-même son enregistrement DNS.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un second montage GCS Fuse sans perdre le montage du wiki, et
> prouver qu'une page est durable.

**Ce que vous allez faire :** ajouter un bucket et un point de montage tout en conservant le montage du wiki · relire les points de montage ·
effectuer une séquence écriture-redémarrage-lecture sur une page.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été exercées sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. DokuWiki est un wiki à fichiers plats dont l'intégralité de l'état (pages, configuration, médias, plugins) réside dans le volume persistant /storage. Cette option DOIT donc être définie sur true : le montage gcs_volume référence le bucket de données du module, et sans lui, gcsfuse ne parvient pas à monter un bucket inexistant, empêchant le conteneur de démarrer. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner. Utilisé uniquement lorsque create_cloud_storage est défini sur true. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le conteneur. DokuWiki est sans état et ne requiert pas de NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. Nécessite l'environnement d'exécution de 2e génération (gen2). |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et attribue au compte de service GCS le rôle d'chiffreur/déchiffreur (encrypter/decrypter). |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement CMEK des images de conteneurs. |

Fonctionnement du stockage sur ce module, d'après la lecture du code :

- Le bucket `data` (`gcs-$SERVICE-data`) est toujours ajouté par la configuration partagée, et les entrées `storage_buckets` y sont **ajoutées**, mises en correspondance par `name_suffix`.
- Le montage du wiki (`gcs-$SERVICE-data` à l'emplacement `/storage`) est conservé lorsque vous listez vos propres `gcs_volumes` : vos entrées y sont ajoutées. Seule une entrée comportant `mount_path = "/storage"` prend sa place.
- `enable_nfs` reste `false` (sa description qualifie DokuWiki de sans état, ce qui est inexact — l'état
  réside dans ce bucket). `create_cloud_storage` doit rester `true` : c'est ce qui crée le bucket `data`.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },  # a new bucket for the extra mount
]
gcs_volumes = [
  # added to the module's own /storage mount; bucket_name empty = derived from the storage_buckets entry "exports"
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

Omettre `mount_options` permet de conserver les valeurs par défaut (`implicit-dirs`, caches de statistiques et de types de 60 secondes).

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-exports` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|bucketName|mountPath"
# expect gcs-$SERVICE-data at /storage and gcs-$SERVICE-exports at /mnt/exports
```

**Séquence écriture-redémarrage-lecture sur une page.** Créez et enregistrez une page intitulée `lab11` dans le wiki, puis forcez une
nouvelle révision et relisez-la :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-data/data/pages/lab11.txt"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/doku.php?id=lab11"   # 200
```

Ouvrez la page dans le navigateur : elle affiche ce que vous avez enregistré. Le fait que vos propres entrées soient ajoutées au montage du wiki se déduit du code ; la dérivation du nom du bucket relève du code du module socle vérifié sur `Odoo_CloudRun` et n'a pas été réexécutée sur DokuWiki. (L'étape de **mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Ne placez pas de volume personnel à l'emplacement `/storage` à moins que son bucket ne contienne le wiki : il remplacerait le
  montage du module, et DokuWiki y démarrerait un nouveau wiki vide.
- `create_cloud_storage = false` supprime le bucket `data`, et avec lui, le wiki.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).
- Le bucket `data` est créé avec la prévention d'accès public `inherited` plutôt que `enforced`,
  laissant ainsi à une règle de projet ou d'organisation le soin de décider s'il pourra un jour être rendu public. Le module
  n'accorde lui-même aucun accès public.
- Le wiki repose sur GCS Fuse, un magasin d'objets dépourvu de verrouillage de fichiers. Cela ne présente aucun risque ici uniquement parce qu'
  une seule instance y écrit (Lab 4) ; veillez à conserver cette configuration.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Cette opération supprime `gcs-$SERVICE-exports` et rétablit le montage du wiki propre au module.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** confirmer à partir du service en cours d'exécution que DokuWiki ne possède pas de base de données, et identifier les paramètres de ce groupe qui n'ont aucun effet.

**Ce que vous allez faire :** lire les variables de base de données et les points de montage de la révision · observer le plan refuser la rotation du mot de passe.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non utilisé par DokuWiki. Plage valide : 16–64. AVERTISSEMENT : modifier ce paramètre sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Il régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, rendant tout retour arrière impossible. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Il ne s'agit PAS du même mécanisme que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez ce paramètre une seule fois, lors du premier déploiement. |

`database_type` est défini sur `NONE` (un paramètre de groupe 0) et `enable_cloudsql_volume` sur `false`. Par conséquent, le
module socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun socket Cloud SQL.
`database_password_length` n'a aucune action à mener, et les alias `db_*_env_var_name` (Annexe)
n'ont aucun lien avec l'alias.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation = true     # Group 6 field; will be refused at plan
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le plan échoue avec `enable_auto_password_rotation = true requires database_type to be
set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0]['env'] if e['name'].startswith(('DB_','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
```

Attendu : aucun socket Cloud SQL parmi les volumes, et toutes les valeurs `DB_*` vides ou absentes — il n'y a
pas d'instance vers laquelle pointer. Les gardes sont du code de socle (`App_CloudRun/validation.tf`) ; le
résultat « pas de base de données » sur ce module relève *uniquement du code*.

#### Points de vigilance {#watch-out-for-10}

- **Ne modifiez pas `database_type`** (Annexe). Un moteur Cloud SQL créerait une base de données que DokuWiki
  ne lit jamais, ajouterait des jobs de base de données et activerait un export nocturne d'une base de données vide.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs Cloud Run ponctuels et périodiques à côté de DokuWiki, y compris
> un job qui lit le wiki depuis son bucket.

**Vous allez :** ajouter une paire enchaînée de jobs d'initialisation · ajouter un job nocturne qui rapporte la
taille du wiki via un montage GCS Fuse · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant le déploiement. DokuWiki est sans état (stateless) et ne nécessite aucun job d'initialisation. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run. (par ex. pour le préchauffage périodique du cache) |

DokuWiki ne fournit **aucun** job d'initialisation propre, il n'y a donc rien à reformuler : tout ce
que vous listez constitue l'ensemble complet. Un job peut monter le wiki en nommant son volume dans `mount_gcs_volumes`
(`"dokuwiki-data"`), et il est alors monté au même chemin `/storage` qu'utilise le service.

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
  name = "wiki-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /storage && ls /storage/data/pages | head -20"]
  mount_gcs_volumes = ["dokuwiki-data"], cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-wiki-size` ainsi que le
déclencheur du scheduler, et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-wiki-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-wiki-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-wiki-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"     # the wiki's size and page names
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-second` se terminant après `lab-first` ; le scheduler est
`ENABLED` avec votre cron ; l'exécution manuelle liste les pages du wiki. Le chaînage des jobs et la planification cron
sont vérifiés sur `Odoo_CloudRun` ; le montage du propre volume GCS du module dans un job relève *uniquement du code*.

#### Pour aller plus loin {#explore-further-10}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.

#### Points de vigilance {#watch-out-for-11}

- Maintenez les jobs en **lecture seule** sur `/storage`. L'application en cours d'exécution est le seul auteur du wiki (Lab 4) ; un
  job qui modifie les pages entre en concurrence avec elle.
- Les jobs d'initialisation exécutent des conteneurs standards avec votre commande ; ils n'exécutent pas DokuWiki.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de DokuWiki, comprendre pourquoi ce module ne peut pas avoir de test de disponibilité, et
> ajouter votre propre alerte sur les métriques.

**Vous allez :** inspecter et ajuster les sondes en direct · constater que le test de disponibilité reste absent · ajouter une
alerte sur le volume de requêtes.
**Temps :** 20 min · **Coût :** faible · **Prérequis :** `support_users` (Lab 2) si vous souhaitez
des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). DokuWiki démarre rapidement ; un court délai initial est suffisant. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). Vérifie périodiquement si le conteneur DokuWiki en cours d'exécution est sain. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité (uptime check) Cloud Monitoring qui sonde périodiquement le service DokuWiki. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

`startup_probe` et `liveness_probe` sont les variables propres à ce module et ce sont celles qui sont utilisées en direct : la
configuration partagée les transmet au socle, qui construit les sondes de la révision à partir de celles-ci.
Toutes deux ont pour valeur par défaut HTTP `/` (démarrage : 10 s de délai, 6 échecs espacés de 10 s ; vivacité : 15 s de délai, toutes les
30 s).

**`uptime_check_config` ne peut pas prendre effet ici.** Le socle ne crée un test de disponibilité que pour
un service qui maintient au moins une instance en cours d'exécution, car un test effectué sur un service à mise à l'échelle à zéro (scale-to-zero)
le signale soit comme étant arrêté pendant qu'il dort, soit le maintient chaud et le facture comme s'il était toujours actif. Ce wrapper fixe
`min_instance_count` à 0, de sorte que `enabled = true` est accepté mais ne crée rien.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }   # accepted; creates nothing
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/doku.php"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée votre règle d'alerte (ainsi que les alertes de processeur et de mémoire, la surveillance étant désormais configurée) et
déploie une nouvelle révision pour la modification des sondes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path)" | grep "$SERVICE" || echo "no uptime check (scale-to-zero)"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité sur `/doku.php` avec `periodSeconds: 60` ; **aucun** test de disponibilité ; une
politique `$SERVICE-request-volume`. *Vérifié sur `App_CloudRun`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module. Le verrou du test de disponibilité est lu à partir du code
(`App_CloudRun/monitoring.tf`).

#### Pour aller plus loin {#explore-further-11}

- Les variables `startup_probe_config` et `health_check_config` sont déclarées mais ne sont pas lues : le
  wrapper transmet `startup_probe` et `liveness_probe` au socle sous ces noms. Modifiez-les
  et les sondes de la révision ne changeront pas.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un moniteur externe vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin,
  il échouerait donc indéfiniment alors que le service est sain.
- `/` et `/doku.php` affichent toutes deux la page d'accueil, l'une ou l'autre prouve donc que Apache, PHP et le bucket
  fonctionnent ensemble. Un identifiant de page inconnu renvoie toujours la vue « le sujet n'existe pas » de DokuWiki — vérifiez le
  code de statut.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indiquerait à l'application concernant Redis, et pourquoi DokuWiki le désactive.

**Vous allez :** lire les paramètres Redis et ce qu'ils injecteraient · voir la règle du plan pour un hôte Redis.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis pour la limitation du taux de requêtes (rate limiting) et la détection de bots dans DokuWiki. Recommandé pour les déploiements publics afin de prévenir les abus. Lorsque la valeur est vraie, configurez redis_host ou le module utilisera 127.0.0.1 par défaut. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est à vrai (par ex. '10.0.0.5'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laisse vide si Redis ne requiert pas d'authentification. Traité comme sensible. Définir une valeur MODIFIE également ce que le module socle injecte : tant qu'il est vide, le module socle injecte REDIS_URL (redis://host:port) ; une fois défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

DokuWiki n'utilise pas Redis ; il met en cache les pages rendues sous forme de fichiers dans `/storage`. `enable_redis` a pour valeur par défaut `false`, et sa description mentionnant « rate limiting and bot detection » (limitation du débit et détection de bots) est copiée d'un autre module — DokuWiki ne dispose pas d'une telle fonctionnalité. Si vous activez Redis, le socle injecte `REDIS_HOST`, `REDIS_PORT` et soit `REDIS_URL`, soit (avec `redis_auth`) un secret `REDIS_AUTH`, que DokuWiki ignore.

#### Étape 1 — Configurer {#step-1--configure-13}

Rien à appliquer pour DokuWiki. Pour voir la règle de protection (guard), soumettez :

```hcl
enable_redis = true
redis_host   = ""          # no host, and enable_nfs = false — nothing to fall back to
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Sans `redis_host`, le socle se replie sur le serveur NFS, qui exécute également Redis ; si NFS est désactivé et qu'aucun serveur n'est détectable, le plan échoue. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS || echo "no REDIS_* variables"
```

Attendu : aucune variable `REDIS_*`. Les règles d'injection (`REDIS_URL` retiré lorsque `redis_auth` est défini, le repli NFS) sont vérifiées sur `App_CloudRun`.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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

#### Pour aller plus loin {#explore-further-12}

- Lire un secret (par exemple celui du lab 6 : `gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"`) et trouver l'entrée DATA_READ correspondante dans l'explorateur de logs (Logs Explorer) — elle n'existe qu'avec la journalisation d'audit activée. Le propre secret de DokuWiki, le mot de passe administrateur, est lu au démarrage d'une instance.

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors d'une première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès — y compris le montage GCS Fuse qui héberge le wiki.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente en bonne santé) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Ne procédez pas à un passage à l'échelle horizontal (scale out).** `max_instance_count` reste à 1 et le minimum est fixé à 0 (Lab 4). Procédez plutôt à un **passage à l'échelle vertical (scale up)** avec `cpu_limit` et `memory_limit` via **Update** — le module gère la spécification du service, de sorte qu'une modification manuelle de `gcloud` serait annulée lors du prochain apply.

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez le stockage et les jobs :**

   ```bash
   gcloud storage ls "gs://gcs-$SERVICE-data/"                                                     # the wiki
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # $SERVICE-files-export (Lab 7), and any you added (Lab 13)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Effectuez une sauvegarde avant des modifications risquées** en copiant le bucket du wiki (Lab 7). Il n'y a pas de base de données ; le job nocturne `$SERVICE-files-export` copie le même bucket dans le bucket de sauvegardes, tel qu'il était lors de sa dernière exécution.

6. **Attention aux quotas régionaux.** Ce service passe à zéro par défaut, il ne consomme donc aucun quota de CPU lorsqu'il est inactif. N'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50   # Apache access and error log
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Monitoring** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (il ne doit jamais dépasser 1) et l'utilisation du CPU et de la mémoire. Le module crée des règles d'alerte CPU et mémoire lorsque la surveillance (monitoring) est configurée (`support_users` ou `alert_policies`). Il n'y a **aucun test de disponibilité (uptime check)** sur ce module (Lab 14). Si `support_users` est défini, le tableau de bord du module s'intitule `Cloud Run Application - Cloud Run Dashboard (…)`, car la configuration de DokuWiki ne définit aucun nom d'affichage (Lab 3).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs de démarrage. Un paramètre `container_port` erroné ou une sonde de santé au démarrage (startup probe) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans logs de conteneur :** lisez le titre de la page (Lab 5) — une erreur 404 de Google (absence de `run.invoker` ou chemin géré par le frontal comme `/healthz`) ou l'erreur 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Wiki neuf et vide :** lisez les montages de la révision (Lab 11). Une entrée personnalisée dans `gcs_volumes` avec `mount_path = "/storage"` remplace le montage du wiki, et DokuWiki démarre dans ce bucket. Seul l'utilisateur `admin` avec le mot de passe généré y existe.
- **Première requête lente :** un démarrage à froid (cold start) après que le service est retombé à zéro instance (Lab 4). C'est normal.
- **Échec d'enregistrement des pages :** confirmez que le bucket est monté et accessible en écriture — `gcloud storage ls "gs://gcs-$SERVICE-data/data/pages/"` devrait afficher les fichiers récemment modifiés — et que le compte de service peut y écrire (Lab 2).
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Échec du plan sur IAP, le périmètre, le SQL personnalisé ou la rotation des mots de passe :** lisez le message — ces barrières de sécurité se déclenchent avant toute modification (Labs 2, 5, 9, 12).
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour trouver le log du build défaillant sous Cloud Build → History. Un tag `application_version` inexistant provoque un échec ici.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution. Si une protection (fence) est activée, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges
propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). Delete lance `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cela supprime tout ce que le module a créé — le service Cloud Run, les buckets GCS (y compris `gcs-$SERVICE-data`, **l'intégralité de votre wiki**), tous les Cloud Run Jobs que vous avez ajoutés, ainsi que les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Le bucket de sauvegarde daté que vous avez créé | `gcloud storage rm -r "gs://$SERVICE-backup-<stamp>"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à DokuWiki pour les tâches 3 à 6 {#dokuwiki-specific-notes-for-tasks-36}

- **Mise à niveau de DokuWiki.** Définissez `application_version` sur un tag amont daté (Lab 3). DokuWiki n'a pas d'étape de migration ; la nouvelle version lit les mêmes fichiers depuis le bucket. Copiez d'abord le bucket (Lab 7).
- **Un secret, pas de base de données.** Secret Manager ne contient que le premier mot de passe de `admin` ; les utilisateurs et les hachages de leurs mots de passe sont des fichiers situés dans le bucket, sous `/storage`.
- **Avant de supprimer,** copiez le wiki à l'extérieur si vous souhaitez le conserver : `gcloud storage cp -r "gs://gcs-$SERVICE-data" ./dokuwiki-storage`.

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
| `display_name` | `"DokuWiki"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance (par ex. 'DokuWiki'). |
| `description` | `"DokuWiki — flat-file wiki on Cloud Run"` | Oui | Brève description de l'objectif de l'application. Remplit la description du service Cloud Run (par ex. 'DokuWiki flat-file wiki'). |
| `container_port` | `8080` | Oui | Port TCP sur lequel DokuWiki (Apache) écoute à l'intérieur du conteneur. L'image dokuwiki/dokuwiki dessert le trafic sur le port 8080. |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy. DokuWiki n'utilise pas de base de données — laissez sur false. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage (pruning). Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. DokuWiki n'utilise pas de base de données — cela doit rester 'NONE'. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, par conséquent cette valeur n'y a AUCUN effet — vérifié en conditions réelles : définir à 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_build_config` | see `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, référentiel cible, `base_image` pour le build personnalisé. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) Cloud Run, qui vérifie périodiquement si le conteneur en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Assurez-vous que l'endpoint de vérification de santé répond rapidement et n'effectue pas d'opérations lourdes. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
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
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Cloud Run, qui détermine quand le conteneur est prêt à recevoir du trafic après son démarrage. Cloud Run ne dirigera pas de requêtes vers l'instance tant que la sonde de démarrage n'aura pas réussi. Utilisez des valeurs généreuses pour period_seconds et failure_threshold pour les applications à démarrage lent. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajoutez des destinataires d'alertes et des étiquettes de coût, et exécutez DokuWiki sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Incrémentez `application_version`, tracez la nouvelle image et la révision qu'elle produit, et découvrez quels champs de nommage n'ont aucun effet ici |
| Lab 4 — Exécution et dimensionnement (Runtime & Scaling) | Dimensionnez le CPU et la mémoire, comprenez pourquoi DokuWiki exécute une seule instance qui passe à zéro, et décidez à quel moment un CPU toujours alloué vaut la peine d'être payé |
| Lab 5 — Ingrès, VPC et IAP | Contrôlez qui peut accéder à l'URL `run.app` et ajoutez la connexion Google en amont du wiki |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Voyez ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, apprenez ce qu'un import fait ici, et sauvegardez vous-même le bucket du wiki |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Voir le plan refuser du SQL personnalisé sur une application sans base de données, et comprendre à quoi servent les paramètres de découverte NFS de ce groupe |
| Lab 10 — Cloud Armor et CDN | Placez un équilibreur de charge HTTPS global, un WAF Cloud Armor et un CDN devant le wiki, et observez le blocage d'une sonde XSS |
| Lab 11 — Cloud Storage et NFS | Ajoutez un bucket et un second point de montage GCS Fuse sans perdre le montage du wiki, et prouvez qu'une page survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Confirmez à partir du service en cours d'exécution que DokuWiki n'a pas de base de données, et voyez quels paramètres de ce groupe n'ont aucun effet |
| Lab 13 — Jobs & Scheduled Tasks | Ajoutez vos propres jobs d'initialisation en chaîne et un job planifié qui rapporte la taille du wiki depuis son bucket |
| Lab 14 — Observability & Health | Ajustez les sondes de DokuWiki, comprenez pourquoi un test de disponibilité ne peut pas être créé sur ce module et ajoutez une règle d'alerte personnalisée |
| Lab 21 — Redis Cache | Voyez exactement quelles variables Redis le module injecterait et pourquoi DokuWiki laisse Redis désactivé |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
