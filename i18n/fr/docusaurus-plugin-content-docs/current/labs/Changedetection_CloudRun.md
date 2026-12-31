---
title: "Changedetection on Cloud Run — Lab Guide"
description: "Lab pratique : déployez Changedetection sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Changedetection_CloudRun.md @ 3ab7d334 sha256:69921ea6268b -->

# Changedetection sur Cloud Run — Guide de lab {#changedetection-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Changedetection_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 25 à 35 minutes, dont une grande partie passée à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 6 à 7 heures.

changedetection.io est un service auto-hébergé qui surveille des pages web et vous avertit lorsqu'elles changent. Le module **Changedetection sur Cloud Run** le déploie en tant que service Cloud Run v2 unique (gen2) écoutant sur le port 5000. Il n'a **pas de base de données** : changedetection.io conserve l'intégralité de son magasin de données — la liste des surveillances (`url-watches.json`) et chaque instantané de chaque page surveillée — sous `/datastore` (le module définit `DATASTORE_PATH = /datastore`), et le module y monte le compartiment (bucket) Cloud Storage `gcs-$SERVICE-storage` avec GCS Fuse. Une seule réinstance est maintenue en fonctionnement à tout moment (`min_instance_count = 1`) car le produit *est* un planificateur d'arrière-plan, et jamais plus d'une (`max_instance_count = 1`) car ce magasin de données n'a qu'un seul écrivain. Le module injecte également l'URL propre du service en tant que `BASE_URL`, que changedetection.io utilise pour les liens dans ses notifications. C'est un wrapper léger : les éléments spécifiques à l'application (un Dockerfile d'une ligne construit `FROM ghcr.io/dgtlmoon/changedetection.io`, épinglé à `0.71.5` lorsque `application_version` est `latest`, le port, le point de montage du magasin de données et les sondes) proviennent de la configuration d'application Changedetection partagée ; il crée un secret (le premier mot de passe d'un nouveau site), aucun job d'initialisation et aucun Redis. Tout le reste — réseau, identité, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités de surveillance et de notification de changedetection.io. C'est de nombreux labs en un : tout le monde déploie et vérifie une référence (baseline), puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1–2).** Déployer une référence avec les valeurs par défaut et la vérifier, y compris la création d'une première surveillance et sa recherche dans le compartiment de stockage. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière. Trois groupes (7, 9 et 12) concernent principalement une base de données SQL que cette application n'a pas ; ces labs montrent ce que font les garde-fous à la place.
- **Partie 3 — Exploiter, observer, dépannner, supprimer (Tâches 3–6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer changedetection.io avec les valeurs par défaut, créer une première surveillance et trouver chaque ressource qu'il a créée | 25–35 min | Référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter changedetection.io sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'app, modifier la version `application_version` et retracer la nouvelle image et la nouvelle révision qu'elle produit | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur/la mémoire, prouver que le planificateur continue de vérifier sans visiteurs, et décider quand le processeur toujours alloué vaut la peine d'être payé | 30–40 min | Oui, si vous activez le processeur toujours alloué | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut atteindre l'URL `run.app` et placer la connexion Google devant le tableau de bord | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et Secret Manager, observer une variable nommée à secret être déplacée automatiquement dans Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, apprendre ce qu'une importation de sauvegarde fait ici, et sauvegarder vous-même le compartiment du magasin de données | 15–20 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Observer le plan refuser le SQL personnalisé sur une application sans base de données, et apprendre ce que feraient les paramètres de découverte NFS de ce groupe | 10–15 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer changedetection.io derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé, et faire en sorte que les liens de notification pointent vers lui | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un compartiment et un second montage GCS Fuse sans perdre le montage du magasin de données, et prouver que vos surveillances survivent à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer que l'application n'a pas de base de données, et contrôler quelle variable achemine l'URL du service dans les notifications | 15–20 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation et un job planifié qui rapporte la taille du magasin de données à partir du compartiment de stockage | 25 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes, créer un test de disponibilité pertinent pour un service permanent et ajouter une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de créer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer changedetection.io depuis la plateforme RAD, créer une première surveillance et localiser chaque ressource provisionnée par le module — y compris le compartiment qui contient l'intégralité du magasin de données.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le compartiment ou la politique déployé.
- Expliquer pourquoi cette application exécute exactement une réinstance permanente, et quand le processeur toujours alloué vaut son coût.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable : la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], d'exécuter les commandes indiquées en tant que Propriétaire du projet, puis de cliquer sur **Verify** [Vérifier]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des labs de fonctionnalités — se modifient ensuite à l'aide du bouton **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple
`changedetectiondemo1a2b3c4d`), et les ressources associées à l'application prennent ce nom en préfixe : le bucket de stockage est
`gcs-$SERVICE-storage`. La Tâche 1 définit `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les paramètres indiqués par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms des variables.
- **Mises à jour sans risque et autres.** Les champs marqués comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (Appliquer les règles de mise à jour sécurisée) du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison non valide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur mentionnant la variable et aucune modification n'est apportée : c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** (Restauration) avant de commencer le lab suivant, sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire ; pensez donc à répéter vos propres saisies précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une nouvelle entrée un nom existant.
- **Vérifier en relisant l'objet déployé.** Un apply réussi indique seulement que Terraform a terminé son travail. Chaque étape de *vérification* lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'point de terminaison (endpoint). Des tests groupés du socle appelé par ce module ont révélé que plusieurs paramètres appliqués sans erreur n'avaient eu aucun effet ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne sont jamais affichées dans le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Changedetection (Cloud Run)** dans la liste des **Platform Modules** (Modules de plateforme), et choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module** (Déployer le module). Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [Confirmer]). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image avec Cloud Build (un wrapper léger autour de l'image officielle changedetection.io), crée le bucket `storage` et démarre le service avec ce bucket monté sur `/datastore`. Il n'y a pas de base de données ni de job d'initialisation, de sorte qu'un premier déploiement consiste principalement en la construction de l'image : comptez environ **10 à 20 minutes**, voire plus si `Services_GCP` doit être provisionné au préalable.

3. Une fois l'opération terminée, recherchez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~changedetection" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

La configuration de base par défaut : 1 vCPU / 1 Gio, **une instance toujours active et jamais plus d'une** (`min_instance_count = max_instance_count = 1`), facturation du processeur basée sur les requêtes
(`cpu_always_allocated = false`), gen2, trafic public entrant (`ingress_settings = "all"`), pas de NFS, pas de
Redis, pas de Cloud SQL, et le bucket `gcs-$SERVICE-storage` monté sur `/datastore`. Un nouveau
site dispose d'un mot de passe généré dans Secret Manager (sortie `admin_password_secret`) ; IAP peut également être placé en amont de celui-ci
(Lab 5).

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **Non** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par tous les modules déployés sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple, prod, dev, t1) — la limite est imposée par la règle des 30 caractères maximum de GCP pour l'ID de compte de service. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne permet pas de déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 200
   ```

   `/` est le chemin appelé à la fois par le démarrage et par la sonde de vivacité. Il a renvoyé 200 lors de l'exécution de base.

2. **Premier lancement.** Ouvrez `$SERVICE_URL` dans un navigateur. Il n'y a pas de
   nom d'utilisateur — connectez-vous avec le mot de passe généré :
   `gcloud secrets versions access latest --secret=<admin_password_secret>`. Ajoutez une surveillance (watch) pour une page que vous
   êtes autorisé à sonder, définissez son intervalle de vérification à une minute et enregistrez-la. Vous pouvez modifier le
   mot de passe dans la page **Settings** (Paramètres) de l'application.

3. **Recherchez votre surveillance dans le bucket.** Le stockage de données repose sur le bucket monté, de sorte que le fichier
   écrit par changedetection.io est visible depuis l'extérieur du conteneur :

   ```bash
   gcloud storage ls "gs://gcs-$SERVICE-storage/"
   # expect url-watches.json and a directory per watch (named by its UUID)
   ```

4. Vérifiez les informations transmises par le module au conteneur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print({e['name']: e.get('value') for e in c['env'] if e['name'] in ('DATASTORE_PATH','BASE_URL','CLOUDRUN_SERVICE_URL','APP_VERSION')}); \
   print('port', c['ports'][0]['containerPort']); print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   ```

   Attendu : `DATASTORE_PATH = /datastore` ; `BASE_URL` égal à `CLOUDRUN_SERVICE_URL` (le
   format de numéro de projet de l'URL du service, `https://$SERVICE-<project-number>.$REGION.run.app`) ;
   le port `5000` ; `minScale` et `maxScale` tous deux à `1` ; `cpu-throttling` `true`.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter changedetection.io sous son propre compte de service à moindre privilège dans un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle d'interdiction IAM (IAM-deny) et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le Propriétaire (Owner) d'un projet ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et des notifications d'alerte de surveillance. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (par ex., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et traits d'union) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et de journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application. Il ne peut donc pas lire les secrets des autres applications, et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours d'exécution peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique d'interdiction IAM (IAM deny policy) permet uniquement à son propre compte de service et à fence_administrators d'y accéder. Le compte partagé perd ainsi son accès à l'échelle du projet à ces ressources. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources isolées de cette application lorsque fence_enabled est actif : quiconque déploie l'application, ainsi que les administrateurs d'urgence (break-glass). (par ex., ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "monitoring" } # lowercase keys/values
dedicated_service_account_id = "changedetection-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et à la création du compte dédié (lors de sa première utilisation), à des canaux de notification et trois politiques d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Comptez environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: changedetection-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~changedetection-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# changedetection.io still works under the new identity (the datastore bucket is reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-storage" --format=json | grep -c "changedetection-lab-sa@"   # expect 1 or more
```

Vérifié sur App_CloudRun (le Groupe 2 correspond au code du socle appelé sans modification par ce module). La seule vérification spécifique à l'application est la dernière ligne : la nouvelle identité doit être capable de lire et d'écrire dans le bucket du magasin de données, sinon l'application démarre avec une liste de surveillance vide.

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de la zone (tenant) ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Cette application possède son propre secret (son premier mot de passe) ; l'autre autorisation spécifique à l'application est celle accordée sur le bucket du magasin de données (la dernière commande ci-dessus).
- **Barrière (visite guidée en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan commence par sonder les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est absent, il **échoue au moment de la planification** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une politique d'interdiction qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte l'ensemble des jobs et le service ; effectuez cette opération pendant une période calme. Vider ce champ fait revenir changedetection.io sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié au périmètre de l'application) ; le compte partagé de la zone (tenant) ne l'est pas.
- `support_users` correspond à de véritables attributions IAM sur le projet, et non à de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant avec le compte partagé ; le compte dédié est supprimé lors du apply.

---


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et le versionnage de l'application, et suivre la propagation d'un changement de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · identifier le nom qui ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"changedetection"` | **Non** | Identifiant interne pour le service Changedetection. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre, 1 à 20 caractères alphanumériques minuscules ou traits d'union. (par ex., 'changedetection', 'changedetection-prod') |
| `application_display_name` | `"Changedetection.io"` | Oui | Nom lisible par l'homme affiché dans l'interface de la plateforme et dans la console Cloud Run. (par ex., 'Changedetection.io') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objet du déploiement. (par ex., 'Website change monitor') |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker changedetection.io. Utilisez 'latest' pour la version la plus récente, ou épinglez une version spécifique. (par ex., 'latest', '0.71.5') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Changedetection (lab)"        # free text, safe to change any time
description              = "Lab: website change monitor"  # becomes the Cloud Run service description
application_version      = "0.71.5"                      # was "latest" — a new tag forces a new build + revision
```

`description` est la variable propre à ce module : la configuration partagée la transmet au socle en tant que description de l'application, qui est inscrite sur le service Cloud Run. Le paramètre `application_description` du socle (Annexe) n'est pas lu par ce wrapper. `application_version` parvient au Dockerfile en tant qu'argument de build `CHANGEDETECTION_VERSION` ; `latest` est converti en l'identifiant `0.71.5` épinglé pour le build, de sorte que passer de `latest` à `0.71.5` compile la même version sous un tag transparent.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version lance Cloud Build (~3 à 5 min) et crée une nouvelle révision ; les champs de nommetique mettent à jour le service en place. Rien n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/changedetection:0.71.5 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 0.71.5

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

La surveillance que vous avez créée dans la Tâche 2 est toujours présente sur `$SERVICE_URL/` — le magasin de données réside dans le bucket, et non dans la révision. Vérifié sur App_CloudRun (augmentation de version → nouveau build et nouvelle révision).

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et relancez apply : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute d'après le tag. Lisez plutôt le **digest** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Relancez apply avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une recompilation nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; toute modification crée un service et un bucket de stockage flambant neufs tout en détruisant les anciens — or, l'ancien bucket contient l'intégralité de votre magasin de données.
- `application_name` additionné de `tenant_id` doit respecter la limite de 63 caractères pour le nommage — une vérification au moment de la planification rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Changedetection.io"` et la valeur par défaut `description`. Laisser `application_version = "0.71.5"` est sans danger (il s'agit de la même version que celle construite par `latest`) ; le rétablir à `latest` déclenche un nouveau build.

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner changedetection.io, prouver que son planificateur continue de vérifier les pages lorsque personne ne visite le site, et décider sur la base de données factuelles si un processeur toujours alloué (always-allocated) vaut la peine d'être payé.

**Ce que vous allez faire :** augmenter le CPU/la mémoire · compter les vérifications planifiées dans les journaux sans trafic entrant · voir ce que fait `min_instance_count = 0` sur un planificateur d'arrière-plan · activer le processeur toujours alloué et relire la révision.
**Durée :** 30 à 40 min · **Coût :** la valeur par défaut maintient déjà une instance en cours d'exécution ; `cpu_always_allocated
= true` facture en plus un vCPU complet 24h/24 jusqu'à ce que vous fassiez un retour arrière · **Prérequis :** une montre avec un intervalle d'une minute (Tâche 2).

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (stockage, IAM) sans déployer changedetection.io. |
| `cpu_limit` | `"1000m"` | Oui | Limite de processeur allouée à chaque instance de conteneur. (par ex. '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. (par ex. '512Mi', '1Gi') |
| `cpu_always_allocated` | `false` | Oui | Lorsque défini sur true, le conteneur se voit allouer du processeur à tout moment, et pas seulement lors du traitement d'une requête. Par défaut à false, ce qui a été MESURÉ comme suffisant pour le planificateur intégré : lors d'un déploiement par défaut avec une surveillance à une minute et sans trafic entrant, les vérifications se sont déclenchées 23 fois en 23 minutes — soit le même compte que pour la variante GKE sur la même période — car un thread de minuterie effectuant une petite requête HTTP a besoin de très peu de processeur. Passez-le à true lorsque les surveillances utilisent le récupérateur de navigateur/Playwright ou des filtres lourds, ce qui représente un vrai travail de processeur et est limité (throttled) entre les requêtes (mesuré ailleurs dans le catalogue à environ 4 fois plus lent). Cette variable était auparavant absente de ce module, de sorte que l'association recommandée dans la description de min_instance_count ne pouvait pas être appliquée du tout : elle n'apparaissait pas sur le formulaire de déploiement et main.tf ne pouvait pas la transmettre. |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. changedetection.io exécute un planificateur intégré qui interroge les URL surveillées à intervalles réguliers, maintenez-le donc à 1 pour que le planificateur existe — à 0, l'instance est supprimée et rien n'interroge. L'allocation du processeur est un paramètre DISTINCT (cpu_always_allocated, désormais déclaré dans ce module) : le mode par défaut basé sur les requêtes a été mesuré comme suffisant pour les vérifications ordinaires (23 vérifications en 23 minutes d'inactivité, correspondant à la variante GKE), ne l'augmentez donc que pour la récupération par navigateur/Playwright ou les filtres lourds. (par ex. 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run. changedetection.io utilise un unique magasin de données local, maintenez-le donc à 1 pour la cohérence des données. (par ex. 1) |
| `container_port` | `5000` | Oui | Port TCP sur lequel le conteneur changedetection.io écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. Par défaut à 5000 (l'interface web de changedetection.io). (par ex. 5000) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant de renvoyer un délai d'attente (timeout) 504. Plage valide : 0–3600. (par ex. 300) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. (par ex. &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource de service Cloud Run. (par ex. &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur Changedetection dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canaris ou bleu-vert. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le HTTP/1.1 standard, ou 'h2c' pour HTTP/1.1 en clair (requis pour Changedetection gRPC). (par ex. 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not applicable — Changedetection has no Cloud SQL database. |

`cpu_limit` et `memory_limit` sont les variables propres de ce module : la configuration partagée les convertit en limites de ressources du conteneur (le `container_resources` du socle dans l'Annexe n'est pas lu par ce wrapper). `min_instance_count` et `max_instance_count` transitent également par la configuration partagée ; `cpu_always_allocated` est transmis directement au socle.
Deux descriptions ci-dessus sont du texte hérité et ne décrivent pas cette application : changedetection.io n'a pas d'interface gRPC (conservez `container_protocol = "http1"`), et son image provient de `ghcr.io` et non de Docker Hub.

#### Étape 1 — Configurer {#step-1--configure-2}

Tout d'abord, avec les valeurs par défaut toujours en place, comptez la fréquence à laquelle votre surveillance d'une minute est vérifiée alors que personne ne visite le service. N'ouvrez pas le tableau de bord et n'appelez pas l'URL pendant les 20 prochaines minutes — chaque requête réinitialise la minuterie d'inactivité de l'instance, ce qui est exactement ce que cette mesure doit éviter :

```bash
sleep 1200
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"Queued watch UUID\"" \
  --project="$PROJECT" --freshness=20m --format="value(timestamp)" | wc -l
```

Appliquez ensuite :

```hcl
cpu_limit            = "2000m"   # 2 vCPU: headroom for heavy filters and many watches
memory_limit         = "2Gi"
cpu_always_allocated = true      # worth it only for browser/Playwright fetching or heavy filters
min_instance_count   = 1         # the default: the scheduler must exist to run
max_instance_count   = 1         # the default: one writer for the datastore
service_labels       = { tier = "monitoring" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (toujours alloué), ainsi que votre libellé et votre annotation.

Le nombre d'activités en période d'inactivité de l'étape 1 doit être proche d'une vérification par minute. C'est sur cette mesure que reposent les valeurs par défaut du module : lors de l'exécution de référence, une surveillance d'une minute a été vérifiée **23 fois en 23 minutes** avec zéro requête entrante et `cpu-throttling = true` — soit le même compte que la variante GKE — car un thread de minuterie émettant une petite requête HTTP ne nécessite presque aucun processeur. La même exécution a vérifié que `cpu_always_allocated = true` fait basculer `cpu-throttling` de `true` à `false`. Le mode de facturation et le comportement de dimensionnement en général sont vérifiés sur App_CloudRun.

#### Pour aller plus loin {#explore-further-2}

- **La mise à l'échelle à zéro (scale to zero) casse le produit.** Définissez `min_instance_count = 0`, appliquez, laissez le service tranquille pendant 30 minutes et répétez le comptage des journaux de l'étape 1 sur cette période. Environ 15 minutes après la dernière requête, Cloud Run supprime l'instance, et à partir de ce moment, rien ne met de vérification en file d'attente — l'application ne fonctionne que lorsque quelqu'un la consulte. `cpu_always_allocated = true` ne résout pas ce problème : il détermine si une instance en *cours d'exécution* obtient du processeur, et non si une instance existe. Définissez à nouveau `min_instance_count = 1` par la suite.
- **Répartition du trafic (Traffic splitting)** (à lire, ne pas exécuter sur un magasin de données qui vous importe). `traffic_split` maintient deux révisions en service simultanément, ce qui signifie deux instances et deux planificateurs écrivant dans le même compartiment (bucket). Le plan l'accepte ; le magasin de données n'a aucune protection contre deux rédacteurs.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour voir la vérification au moment du plan du module.

#### Points de vigilance {#watch-out-for-2}

- **Conservez `max_instance_count = 1`.** Le magasin de données est constitué de fichiers simples sur un compartiment partagé avec un seul rédacteur supposé ; une deuxième instance exécute un deuxième planificateur sur les mêmes fichiers.
- `container_port` doit rester à 5000 — l'image y écoute et les sondes l'appellent.
- `memory_limit` en dessous de 512Mi est rejeté par gen2 Cloud Run.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du lab 14.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "1Gi"
cpu_always_allocated = false
min_instance_count   = 1
max_instance_count   = 1
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière crée une révision de plus et arrête la facturation du processeur toujours alloué.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler les réseaux pouvant atteindre l'URL `run.app` de changedetection.io et exiger une
> connexion Google avant que quiconque ne voie le tableau de bord, en plus du propre mot de passe de l'application.

**Vous allez :** restreindre le trafic entrant (ingress) et observer la 404 distincte · choisir un mode de trafic sortant (egress) · lire (ou
appliquer) IAP et voir les garde-fous lors du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration
externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la
console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux
projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'internal' pour un accès réservé au cluster (recommandé pour les charges de travail de base de données), 'all' pour un accès public à Internet, ou 'internal-and-cloud-load-balancing' en présence d'un équilibreur de charge (Load Balancer). Changedetection.io est un tableau de bord web destiné aux utilisateurs, cette valeur est donc définie par défaut sur 'all' pour un accès public par navigateur. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle le trafic sortant routé via le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918, ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service auxquels l'accès est accordé via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google auxquels l'accès est accordé via IAP. (ex. : ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe) :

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

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200. Vérifié sur App_CloudRun (l'ingress, l'egress et IAP font partie du code du module socle). Le planificateur n'est pas affecté par l'ingress : les vérifications sont des appels sortants, les surveillances continuent donc de s'exécuter pendant que l'URL est fermée.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : un `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` non authentifié
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède au tableau de bord.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` affiche
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant toute modification. C'est délibéré : l'activation d'IAP
  supprime l'accès public lors du même apply, un échec ultérieur laisserait donc l'application accessible par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine chaque vérification de page et notification via le VPC
  et Cloud NAT, de sorte que les sites que vous surveillez voient l'adresse NAT au lieu d'une adresse de passerelle Google.
  Vérifiez que le service renvoie toujours 200 et que la prochaine vérification planifiée réussit toujours.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ;
  la page `Error 404 (Not Found)!!1` de Google = autorisation d'appel (invoker) manquante ; la page
  404 propre à changedetection.io = mauvais chemin.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec `enable_cdn` du lab 10.
- Avec `ingress_settings = "all"` et sans IAP, le service accorde le rôle invoker à `allUsers`, afin que
  tout le monde puisse ouvrir la page de connexion. Le mot de passe de l'application ou IAP empêche les étrangers d'entrer ; l'ingress seul n'identifie pas les utilisateurs.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP restaure la liaison d'invocation publique.

---


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · voir une variable en texte clair nommée comme un identifiant être convertie en secret · ajouter une annotation de service personnalisée et des libellés de service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run. (ex. : &#123; FETCH_WORKERS = "10" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet la fin de la réplication globale de Secret Manager. Plage valide : 0 à 300. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. (ex. : '2592000s' pour 30 jours) |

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant, le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez le secret créé par le module pour `LAB_PASSWORD` : `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name)" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format lors du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification ; rien ne fait pivoter une valeur. Cette application n'a pas de mot de passe de base de données, `enable_auto_password_rotation` (lab 12) ne s'applique donc pas.
- Vérifié sur App_CloudRun. Le seul secret que le module définit de lui-même est le premier mot de passe ; utilisez ce groupe pour les paramètres que vous ajoutez vous-même, tels que les identifiants de notification que vous choisissez de passer en tant que variables d'environnement.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et faites un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre le rôle de ce groupe pour une application sans base de données, apprendre ce qu'y fait un import de sauvegarde, et réaliser une copie du datastore de changedetection.io que vous pourrez restaurer.

**Vous allez :** trouver le job de sauvegarde de fichiers et son planificateur · lire ce que ferait un import de sauvegarde · copier le bucket du datastore vers une sauvegarde datée et restaurer un watch à partir de celle-ci.
**Durée :** 15 à 20 min · **Coût :** faible (une copie du bucket) · **Prérequis / configuration externe :**
aucuns.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver (ex. '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS (ex. 7). |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'import de sauvegarde unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive (ex. 'gcs'). |
| `backup_uri` | `""` | **No** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde (ex. 'tar'). |

Ce qu'ils font ici, d'après le code :

- Le job `db-export` du socle sauvegarde une **base de données Cloud SQL**. Il n'est créé que lorsque le socle en trouve une pour cette application et, avec `database_type = "NONE"` (déterminé par la configuration partagée), il ne cherche aucun moteur. Comme ce site possède son propre bucket, le socle crée plutôt le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le démarre à `backup_schedule`. Le job copie les fichiers de `gcs-$SERVICE-storage` dans `files/storage/` du bucket `gcs-$SERVICE-backups`, tels quels. Un site sans dossier sur le disque partagé ne génère aucune archive `backups/backup-<time>.tar.gz`, uniquement cette copie. `backup_retention_days` n'a rien à supprimer sur ce site : le job de sauvegarde supprime les archives plus anciennes que ce nombre de jours, et un site ne comportant que des buckets n'en a aucune ; la copie en cours d'exécution dans `files/` n'est jamais purgée.
- `enable_backup_import = true` n'est plus refusé au moment du plan (il l'était avant l'existence de la sauvegarde de fichiers). La mise à jour crée le job `$SERVICE-files-import` et l'exécute. Un site sans dossier sur le disque partagé n'a pas d'archive, donc `backup_file` peut rester tel quel : le job recopie chaque bucket depuis `files/<bucket>/` du bucket de sauvegardes du site, et ce uniquement lorsqu'aucun des buckets du site ne contient de fichier. Sur ce site en cours d'exécution, dont le bucket contient des fichiers, il s'arrête avec l'erreur *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has been changed."* et la mise à jour échoue.
  Pour restaurer, déployez un nouveau site avec `deploy_application = false`, copiez le dossier `files/` de l'ancien bucket de sauvegardes du site dans le nouveau (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), puis mettez à jour avec `deploy_application = true` et `enable_backup_import = true` ; consultez *A site that has only buckets* dans le [guide App_CloudRun](../modules/App_CloudRun.md).
- **`backup_uri` est inerte.** Sa description indique qu'il est transmis en tant que `backup_file`, mais `main.tf` transmet la variable d'annexe `backup_file`, et non `backup_uri`. Rien ne lit `backup_uri`.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à configurer : la sauvegarde de fichiers s'exécute avec les valeurs par défaut. Laissez l'import désactivé — sur ce site en cours d'exécution, son job s'arrêterait avec une erreur (voir ci-dessus) :

```hcl
backup_schedule      = "0 2 * * *"   # the default: the scheduler starts the files backup job daily at 02:00 UTC
enable_backup_import = false
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Rien à appliquer si vous avez conservé les valeurs par défaut. (Avant l'existence de la sauvegarde de fichiers, une mise à jour (**Update**) avec `enable_backup_import = true` échouait au stade du **plan** avec `enable_backup_import = true requires
database_type to be set to a valid database engine (not "NONE")`.)

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# The files backup of this database-less app
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (no …-db-export job)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Sauvegardez à présent ce qui importe — le bucket du datastore — et restaurez à partir de celui-ci :

```bash
STAMP=$(date -u +%Y%m%d-%H%M)
gcloud storage buckets create "gs://$SERVICE-backup-$STAMP" --project="$PROJECT" --location="$REGION"
gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://$SERVICE-backup-$STAMP/"
gcloud storage ls "gs://$SERVICE-backup-$STAMP/"          # url-watches.json and the per-watch folders
```

Le job de sauvegarde de fichiers, son planificateur et le job d'import font partie du code du socle (`App_CloudRun/files_backup.tf`) et n'ont pas été exécutés sur ce module : ils sont ici *uniquement sous forme de code* — lisez les deux commandes de liste ci-dessus plutôt que de vous fier à cette phrase.

#### Pour aller plus loin {#explore-further-5}

- Supprimez un watch dans le tableau de bord, puis recopiez son dossier et `url-watches.json` depuis votre bucket de sauvegarde pendant que le service n'écrit **pas** (définissez brièvement `min_instance_count = 0` et attendez que le nombre d'instances atteigne zéro, ou acceptez que l'application en cours d'exécution puisse écraser le fichier).
- Forcez une nouvelle révision (l'astuce `LAB_RESTART` du lab 11) et vérifiez que le watch est revenu.
- changedetection.io propose également son propre téléchargement de sauvegarde depuis son interface Web ; il capture les mêmes fichiers de l'intérieur de l'application.

#### Points de vigilance {#watch-out-for-5}

- Une restauration par copie de fichiers sous une instance en cours d'exécution peut être écrasée par la prochaine sauvegarde de l'application. Arrêtez d'abord les écritures, comme décrit ci-dessus.
- La suppression du déploiement supprime `gcs-$SERVICE-storage` ainsi que tout son contenu (`force_destroy`). Votre bucket de sauvegarde vous appartient et n'est pas supprimé avec lui.

#### Rétablir {#revert-5}

```hcl
enable_backup_import = false
```

Supprimez le bucket de sauvegarde lorsque vous n'en avez plus besoin :
`gcloud storage rm -r "gs://$SERVICE-backup-$STAMP"`.

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire (Binary Authorization) pour le service, observer ses actions et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses équivalents · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (autorisation binaire) / 40 min ou plus (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un jeton d'accès personnel (Personal Access Token, portées `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur (trigger) Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (ex. 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Yes | Jeton d'accès personnel (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets correspondants. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de chaque image. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Autorisation binaire (sans configuration externe) :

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

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique d'autorisation binaire et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre locataire (tenant) et le nom de l'application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, configurez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin d'exécution** : chaque étape possède son propre service et son propre stockage. Pour cette application, cela signifie que chaque étape dispose de son **propre bucket de datastore**, de sorte que les watches créés dans `dev` n'apparaissent pas dans `prod`.
- Vérifié sur App_CloudRun (relecture de l'autorisation binaire et gardes-fous Cloud Deploy au moment du plan) ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et sont présentés *uniquement sous forme de code* pour ce module.
- Le jeton GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** voir le plan refuser le SQL personnalisé sur une application sans base de données, et comprendre les
> deux paramètres de découverte NFS qui partagent ce groupe.

**Vous allez :** soumettre une configuration SQL personnalisé et lire l'erreur du plan · lire ce que les paramètres de découverte NFS sélectionneraît si vous activiez le NFS.
**Temps :** 10 à 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécuter des scripts SQL personnalisés depuis un bucket GCS. Non applicable à Changedetection (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS contenant les scripts SQL. Non applicable à Changedetection. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin pour les scripts SQL dans GCS. Non applicable à Changedetection. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter les scripts SQL en tant qu'utilisateur root. Non applicable à Changedetection. |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour l'auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (par ex. 'app-nfs'). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`nfs_instance_name` et `nfs_instance_base_name` sont transmis au socle, mais ne comptent
que lorsque `enable_nfs = true` (Lab 11), que ce module laisse désactivé : changedetection.io conserve son
magasin de données dans le bucket de stockage, et non sur NFS. Avec NFS activé, un `nfs_instance_name`
vide auto-découvre le serveur NFS partagé que `Services_GCP` fournit ; un nom épingle une VM spécifique ; et
`nfs_instance_base_name` nomme la VM que le socle crée lui-même uniquement dans un
déploiement autonome sans `Services_GCP`.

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
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# expect nothing: no custom-SQL job was created
```

La protection est du code du socle (`App_CloudRun/validation.tf`) ; le job SQL personnalisé lui-même est
vérifié sur Odoo_CloudRun, qui dispose d'une base de données pour l'exécuter.

#### Pour aller plus loin {#explore-further-7}

- Lire le résultat de la découverte NFS du socle sans activer NFS pour cette application : lister les VMs NFS
  que `Services_GCP` exécute avec `gcloud compute instances list --project="$PROJECT" --filter="name~nfs"`.
  C'est le serveur qu'un `nfs_instance_name` vide sélectionnerait.

#### Points de vigilance {#watch-out-for-7}

- N'activez pas `enable_nfs` pour cette application pour la "rendre persistante" : le magasin de données est déjà
  persistant dans le bucket, et un partage NFS au niveau du `/mnt/nfs` par défaut est un chemin dans lequel changedetection.io
  n'écrit jamais.

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer changedetection.io derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'applications web,
> d'un CDN facultatif et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à
changedetection.io sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont
bloquées · activer le CDN · pointer les liens de notification vers le nouveau nom d'hôte.
**Temps :** 30 à 45 min (le provisionnement du certificat domine) · **Coût :** oui — une règle de transfert
globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages d'adresses IP CIDR autorisées pour l'accès administratif. (par ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (par ex. ['changedetection.example.com']) |
| `enable_cdn` | `false` | Yes | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définir sur 0 pour désactiver. (par ex. 7) |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. (par ex. true) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc aucun effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 jours (valeur de Services_GCP). |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définir sur 0 pour désactiver. (par ex. 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc aucun effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à 30 jours (valeur de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, table de routage URL, IP
globale, certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend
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

# changedetection.io through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le débit, et les deux
URL de sonde renvoient **403**. Vérifié sur App_CloudRun (l'équilibreur de charge, les règles WAF, le basculement du trafic entrant et la protection CDN font partie du code du socle).

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `changes.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["changes.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez les accès CDN sur un actif statique : trouvez-en un dans le code source de la page (`curl -s "https://$LB_HOST/" | grep -o 'src="[^"]*"' | head`),
  puis répétez `curl -sI "https://$LB_HOST/<that-path>" | grep -i -E "age|cache"` plusieurs fois.
- **Liens de notification.** `BASE_URL` contient toujours l'URL `run.app`, qui est fermée une fois que Cloud
  Armor est activé, de sorte que les liens dans les notifications de modification pointeraient vers une adresse que personne ne peut ouvrir. Définissez
  `service_url_env_var_name = ""` (Lab 12) et `environment_variables = { BASE_URL = "https://<LB_HOST>" }`
  (Lab 6), appliquez, et relisez `BASE_URL` depuis la révision.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, utilisez le nom d'hôte de l'équilibreur de charge pour le tableau de bord ; l'URL `run.app`
  renvoie l'erreur 404 du trafic entrant. Les vérifications planifiées sont sortantes et continuent de s'exécuter normalement.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas le CDN avec IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la règle, le certificat et l'IP, et rétablit le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un compartiment et un second point de montage GCS Fuse sans perdre le montage du magasin de données, et
> prouver que vos surveillances sont persistantes.

**Vous allez :** ajouter un compartiment et un point de montage à côté de celui du magasin de données · relire les points de montage ·
effectuer une séquence écriture-redémarrage-lecture sur une surveillance.
**Temps :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été utilisées sur ce module.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Contrôle si le module provisionne des compartiments GCS. |
| `storage_buckets` | `[]` | **No** | Compartiments GCS supplémentaires à provisionner. Le compartiment de stockage Changedetection est créé automatiquement. |
| `enable_nfs` | `false` | **No** | Fournit un dossier réseau partagé (NFS) monté dans le service Cloud Run. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté (ex. : '/mnt/nfs'). |
| `gcs_volumes` | `[]` | **No** | Compartiments GCS à monter en tant que volumes de système de fichiers via GCS Fuse. Le compartiment de stockage Changedetection est ajouté automatiquement. |
| `manage_storage_kms_iam` | `false` | **No** | Si la valeur est true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **No** | Si la valeur est true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |

Fonctionnement du stockage sur ce module, lu à partir du code :

- Le compartiment `storage` (`gcs-$SERVICE-storage`) est toujours ajouté par la configuration partagée, et
  les entrées `storage_buckets` y sont **ajoutées**, mises en correspondance par `name_suffix`.
- Vos entrées `gcs_volumes` sont ajoutées au montage du magasin de données propre au module, mises en correspondance par `name`. Seule
  une entrée nommée `storage` le remplace, n'utilisez donc pas ce nom : avec un autre chemin,
  changedetection.io démarrerait avec une liste de surveillances vide sur le disque temporaire du conteneur.
- `enable_nfs` reste `false` : rien dans cette application n'écrit dans `nfs_mount_path`.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },  # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "exports"
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-exports` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|bucketName|mountPath"
# expect gcs-$SERVICE-storage at /datastore and gcs-$SERVICE-exports at /mnt/exports
```

**Écriture-redémarrage-lecture sur une surveillance.** Ajoutez une seconde surveillance dans le tableau de bord, notez son nom, puis forcez
une nouvelle révision et relisez-la :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-storage/url-watches.json" | python3 -m json.tool | grep -i '"url"'
```

Rechargez le tableau de bord : les deux surveillances doivent toujours y figurer, avec leur historique. L'exécution de référence a trouvé le magasin de données dans ce compartiment avec un véritable historique de vérification ; la
dérivation du nom du compartiment est du code du socle vérifié sur Odoo_CloudRun. (L'étape **Update** suivante supprime à nouveau
la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les compartiments à l'aide d'une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne nommez pas une entrée `gcs_volumes` par le nom `storage`.** Cela remplacerait le montage `/datastore` du module.
- `create_cloud_storage = false` supprime le compartiment de stockage, et avec lui le magasin de données.
- La suppression d'une entrée de `storage_buckets` supprime ce compartiment et son contenu (`force_destroy`
  a pour valeur par défaut true).
- Le magasin de données se trouve sur GCS Fuse, un stockage d'objets sans verrouillage de fichiers. Cela ne fonctionne en toute sécurité ici
  que parce qu'exactement une seule instance y écrit (lab 4) ; conservez ce fonctionnement.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-exports`. Le montage du magasin de données propre au module demeure.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** confirmer à partir du service en cours d'exécution que changedetection.io n'a pas de base de données, observer le
> plan refuser la rotation des mots de passe, et contrôler quelle variable porte l'URL du service.

**Vous allez :** lire les variables de base de données et les montages de la révision · soumettre une rotation de mot de passe et
lire l'erreur du plan · renommer la variable d'URL et la relire.
**Temps :** 15–20 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Non référencé — Changedetection n'a pas de base de données SQL ; database_type est défini de manière fixe sur NONE par Changedetection_Common. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Changedetection n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité (ex. : 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification de la base de données. Le mot de passe est régénéré dans Terraform et une nouvelle version est écrite dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie une rotation automatisée des mots de passe de base de données. Non applicable — Changedetection n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après une rotation de mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — Changedetection n'a pas de base de données SQL (ex. : 90). |
| `service_url_env_var_name` | `"BASE_URL"` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run en plus de CLOUDRUN_SERVICE_URL standard. changedetection.io lit BASE_URL pour construire des liens absolus dans les notifications, cette valeur est donc définie par défaut sur 'BASE_URL' ici (le socle injecte l'URL de service prédite). Définissez une valeur vide pour n'injecter que CLOUDRUN_SERVICE_URL (ex. : 'BASE_URL'). |

Ce qui est actif ici : uniquement `service_url_env_var_name`. Le moteur est fixé à `NONE` par la configuration
partagée, ce qui est lu par le socle ; `database_type` dans le formulaire alimente uniquement les
contrôles au moment du plan du socle, et le module définit également en dur `enable_cloudsql_volume = false`.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
service_url_env_var_name      = "APP_PUBLIC_URL"   # renames the injected URL variable
enable_auto_password_rotation = true               # will be refused at plan
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Le plan échoue avec `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`. Définissez `enable_auto_password_rotation = false`,
conservez le renommage de l'URL et appliquez à nouveau (~3 min, une nouvelle révision).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0]['env'] if e['name'].startswith(('DB_','BASE_URL','APP_PUBLIC','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
```

Attendu : `APP_PUBLIC_URL` égal à `CLOUDRUN_SERVICE_URL`, **plus de `BASE_URL`**, aucun
socket Cloud SQL parmi les volumes, et des valeurs `DB_*` vides ou absentes — il n'y a pas d'instance vers laquelle
pointer. Le chemin `database_type = "NONE"` et ses contrôles sont vérifiés sur App_CloudRun.

#### Pour aller plus loin {#explore-further-10}

- `BASE_URL` n'étant plus présent, envoyez une notification de test depuis les paramètres d'une surveillance dans le tableau de bord et
  examinez le lien qu'elle contient : changedetection.io ne connaît plus sa propre adresse publique.

#### Points de vigilance {#watch-out-for-10}

- Conservez `service_url_env_var_name = "BASE_URL"` à moins de définir vous-même `BASE_URL` (le lab 10 le fait
  pour un nom d'hôte de répartiteur de charge). Les notifications sans cela comportent des liens inutilisables.
- `database_password_length` et les paramètres de rotation n'ont aucun effet ici ; les modifier
  n'a aucun effet bénéfique ni nuisible.

#### Rétablir {#revert-10}

```hcl
service_url_env_var_name      = "BASE_URL"
enable_auto_password_rotation = false
```

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs Cloud Run uniques et récurrents aux côtés de changedetection.io,
> dont un qui lit le magasin de données depuis le bucket de stockage.

**Vous allez :** ajouter une paire de jobs d'initialisation enchaînés · ajouter un job nocturne qui rapporte la
taille du magasin de données via un montage GCS Fuse · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés pendant le déploiement. Changedetection ne nécessite aucun job d'init par défaut ; ne fournissez des jobs que pour des tâches de chargement de données personnalisées ou de migration. |
| `cron_jobs` | `[]` | Oui | Tâches planifiées récurrentes déployées en tant que jobs Cloud Run. (par ex. pour des instantanés de collections ou des tâches de maintenance). |

Contrairement aux modules adossés à une base de données, celui-ci ne fournit **aucun** job d'initialisation propre, il n'y
a donc rien à réaffirmer : tout ce que vous listez constitue l'ensemble complet. Un job peut monter le magasin de données en
nommant son volume dans `mount_gcs_volumes` (`"storage"`), il est alors monté au même chemin
`/datastore` utilisé par le service.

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
  name = "datastore-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /datastore && ls /datastore | head -20"]
  mount_gcs_volumes = ["storage"], cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-datastore-size` ainsi que le déclencheur
Scheduler, et exécute la chaîne d'initialisation dans l'ordre. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-datastore-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-datastore-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-datastore-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"     # the datastore size and url-watches.json
```

Résultat attendu : les deux jobs d'init ont réussi, `lab-second` se terminant après `lab-first` ; le planificateur est
`ENABLED` avec votre cron ; l'exécution manuelle liste `url-watches.json` et les dossiers surveillés. Le chaînage
des jobs et la planification cron sont vérifiés sur Odoo_CloudRun ; le montage du volume GCS propre au module dans un
job relève *uniquement du code* sur ce module.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relâchez un apply : le job du planificateur devient `PAUSED`.

#### Points de vigilance {#watch-out-for-11}

- Maintenez les jobs en **lecture seule** vis-à-vis de `/datastore`. L'application en cours d'exécution est le seul auteur du
  magasin de données (Lab 4) ; un job qui modifie `url-watches.json` entre en concurrence avec elle.
- Les jobs d'init exécutent des conteneurs simples avec votre commande ; ils n'exécutent pas changedetection.io.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de changedetection.io, obtenir un test de disponibilité (uptime check) qui vous alerte, et ajouter
> votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes de vie · créer un test de disponibilité sur `/` · ajouter une
alerte sur le volume de requêtes.
**Temps :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (la valeur par défaut ici) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. changedetection.io sert son interface web (HTTP 200) sur '/' une fois prête. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. changedetection.io sert du HTTP 200 sur '/' (l'interface web / page de connexion) sans authentification au niveau transport, ce qui en fait une cible de vivacité sûre. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration alternative de la sonde de vivacité. Utilise / (l'interface web / page de connexion). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Changedetection. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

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

`startup_probe` et `liveness_probe` sont les variables propres de ce module et constituent celles qui sont actives : la
configuration partagée les transmet au socle, qui génère les sondes de la révision à partir d'elles.
`startup_probe_config` et `health_check_config` (également dans ce groupe) ne sont **pas lues** par le
chemin du socle de ce wrapper — les modifier ne change rien.

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte,
et déploie une nouvelle révision pour la modification des sondes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Résultat attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10
est appliqué) ; une politique `$SERVICE-request-volume`. Dans la Console, **Monitoring → Uptime checks**
indique que le test réussit depuis plusieurs régions en quelques minutes. Le câblage des sondes, du test de disponibilité et
des alertes est vérifié sur App_CloudRun ; le fait que `/` réponde 200 sur cette image provient de
l'exécution de base.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et relâchez un apply : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service à mise à l'échelle à zéro (scale-to-zero) le signale soit comme inactif pendant qu'il dort, soit le maintient
  chaud en le facturant silencieusement comme toujours actif.
- Modifiez `startup_probe_config` ou `health_check_config` et observez l'absence de changement sur la révision —
  ce qui confirme quels champs sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Un composant `/` sain prouve que le serveur web répond, et non que les vérifications s'exécutent. Le signal indiquant que le
  produit fonctionne est la ligne de journal du planificateur (Lab 4) ; envisagez une alerte basée sur les logs en cas d'absence.
- Le test de disponibilité ici ne modifie pas le profil de coût, car le module maintient déjà une
  instance active. Sur un module réglé sur `min_instance_count = 0`, un test fréquent le maintiendrait
  silencieusement au chaud.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

### Lab 23 — VPC Service Controls et journalisation d'audit (Groupe 23) {#lab-23--vpc-service-controls--audit-logging-group-23}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ / DATA_WRITE / ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume de Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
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

**Mise à jour** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **bien que vous ayez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement passé, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-13}

- Lisez un objet du compartiment du datastore (`gcloud storage cat "gs://gcs-$SERVICE-storage/url-watches.json" > /dev/null`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.
- Vérifié sur App_CloudRun (relecture de la configuration d'audit, et VPC-SC signalé comme ignoré dans un projet sans organisation).

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Avec un paramètre `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-13}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées d'instance min/max et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une
   modification manuelle via `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Effectuez une sauvegarde avant des modifications risquées** en copiant le compartiment du datastore (Lab 7). Il n'y a pas de base de données pour cette application ; le job de sauvegarde nocturne des fichiers copie le même compartiment dans le compartiment de sauvegarde.

6. **Attention aux quotas régionaux.** Ce service maintient une instance active 24h/24 et 7j/7 par conception. Ne le réduisez pas à zéro pour économiser du quota, à moins d'accepter qu'aucune page ne soit vérifiée pendant qu'il est arrêté (Lab 4) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur
   et de la mémoire. Le module crée des règles d'alerte pour le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et consultez Alertes (Alerting) → Règles (Policies).

3. **Activité du planificateur** — chaque vérification mise en file d'attente enregistre une ligne contenant `Queued watch UUID` ; les compter sur une période donnée (Lab 4) est la preuve la plus directe que le produit fonctionne.

4. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics
au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur
du conteneur.

- **Révision non saine / le service ne dessert pas le trafic :** inspectez la dernière révision et ses
  journaux à la recherche d'erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais paramètre `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision de devenir prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — erreur 404 de l'application, erreur 404 de Google (absence de `run.invoker` ou chemin géré par le frontal comme `/healthz`) ou erreur 404 de l'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreur 200 mais aucune vérification ne se produit :** `/` renvoie 200 alors que le planificateur est inactif ou absent. Comptez les lignes de journal `Queued watch UUID` (Lab 4) ; zéro sur plusieurs intervalles à `min_instance_count = 0` signifie que l'instance a été supprimée (reaped).
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
  Le module fournit son propre job, la sauvegarde des fichiers `$SERVICE-files-export` (Lab 7) ; tout autre job listé est un job que vous avez ajouté (Lab 13).
- **Le test de disponibilité échoue sur un service sain :** il sonde `/healthz` via le frontal ; utilisez `/` (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Observateurs (watches) manquants après un redémarrage :** lisez les points de montage de la révision (Lab 11). Une entrée `gcs_volumes` personnelle nommée `storage` avec un autre chemin remplace le point de montage du datastore, et l'application démarre à vide sur un disque temporaire.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence), un SQL personnalisé ou la rotation de mots de passe :** lisez le message — ces protections se déclenchent avant toute modification (Labs 2, 5, 9, 12).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique Cloud Build pour le
  journal du build ayant échoué sous Cloud Build → Historique (History).
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution et
  assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière active, toute identité extérieure à `fence_administrators` se voit refuser l'accès par conception.
- **Erreur `Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services permanents (always-on) ; réduisez les autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour les spécificités
liées à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [Supprimer]) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, les buckets GCS (y compris `gcs-$SERVICE-storage`, **votre datastore complet**), tous les Cloud Run Jobs que vous avez ajoutés, ainsi que les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments qui n'appartiennent pas au module — supprimez-les vous-même :

| Laissé par | Élément | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Le bucket de sauvegarde daté que vous avez créé | `gcloud storage rm -r "gs://$SERVICE-backup-<stamp>"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete** [Supprimer].

---

### Notes propres à Changedetection pour les tâches 3 à 6 {#changedetection-specific-notes-for-tasks-36}

- **Mise à niveau de changedetection.io.** Définissez `application_version` sur un tag amont exact (Lab 3). L'image est reconstruite à partir de ce tag ; le datastore dans le bucket est réutilisé par la nouvelle révision. Copiez d'abord le bucket (Lab 7) — une version plus récente peut réécrire `url-watches.json` dans un format qu'une version plus ancienne ne peut pas lire.
- **Un secret, pas de base de données.** Le secret est le premier mot de passe d'un nouveau site. Tout le reste de l'état se trouve dans le bucket, ainsi que dans un mot de passe que vous définissez également dans les paramètres de l'application.
- **Avant de supprimer,** copiez le datastore à l'extérieur si vous souhaitez conserver vos surveillances (watches) : `gcloud storage cp -r "gs://gcs-$SERVICE-storage" ./changedetection-datastore`.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne sont jamais affichés sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. (par ex., "Changedetection Cloud Run : déploie le moniteur de surveillance de sites web changedetection.io sur Google Cloud Run.") |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste d'autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. (par ex., ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'humain pour l'UI de confirmation de déploiement) pour décider quels bascules create_* de Services_GCP doivent être activées lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; basculer vers Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste des services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. (par ex., 50) |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-le sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un sidecar Cloud SQL Auth Proxy. Changedetection n'utilise pas Cloud SQL — cela doit rester faux. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin de la socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod) ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit joindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (ingress) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run distincts nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous forme de `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut (ingress) est interne uniquement. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | **Non lu par ce wrapper.** La description du service provient de `description` (Lab 3). |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** que le socle importerait ; transmis par `main.tf`. Cette application n'utilisant qu'un bucket n'a pas d'archive, l'import n'en a donc pas besoin : il recopie le bucket depuis `files/` du bucket de sauvegardes, uniquement vers un nouveau site (Lab 7). |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | `""` | Oui | URI de l'image pour `prebuilt` (requis dans ce cas — vérification au moment du plan), ou source de mise en miroir. |
| `container_image_source` | `"custom"` | Oui | **Non lu par ce wrapper.** La configuration partagée fixe la source de l'image à `custom` : Cloud Build compile le Dockerfile en une ligne `FROM ghcr.io/dgtlmoon/changedetection.io`. |
| `container_resources` | voir `variables.tf` | Oui | **Non lu par ce wrapper.** Les limites du conteneur proviennent de `cpu_limit` et `memory_limit` (Lab 4). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (le même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | `false` | Oui | **Inerte ici.** `main.tf` définit en dur `enable_redis = false` pour le socle : changedetection.io n'utilise pas Redis. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données termine son exécution avant d'annuler. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se figer jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins sur les durées d'expiration des tâches du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secret Secret Manager pour lesquels le SA de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'il est appelé depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement de App_CloudRun en mode autonome n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Yes | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (données géospatiales), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé depuis un module wrapper, et non directement de cette variable. Définir cette variable lors du déploiement de App_CloudRun en mode autonome n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR de sous-réseau primaire du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que cette variable est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois définie, le socle injecte REDIS_AUTH en tant que SECRET plutôt que variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `redis_host` | `""` | Oui | Hôte Redis explicite (par ex., une IP Memorystore). Memorystore n'est jamais découvert automatiquement. |
| `redis_port` | `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter changedetection.io sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le CPU et la mémoire, prouver que le planificateur continue de vérifier sans visiteurs, et décider quand un CPU toujours alloué vaut son prix |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant le tableau de bord |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer une variable nommée d'après un identifiant être déplacée automatiquement vers Secret Manager, et ajouter des libellés et annotations au service |
| Lab 7 — Sauvegarde et maintenance | Voir ce que la sauvegarde planifiée copie lorsqu'il n'y a pas de base de données, comprendre ce qu'fait une importation de sauvegarde ici, et sauvegarder vous-même le bucket du datastore |
| Lab 8 — CI/CD et intégration GitHub | Activer l'autorisation binaire et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Observer le plan refuser du SQL personnalisé sur une application sans base de données, et comprendre ce que feraient les paramètres de découverte NFS de ce groupe |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant changedetection.io, sur un domaine nip.io ou personnalisé, et faire en sorte que les liens de notification pointent vers lui |
| Lab 11 — Cloud Storage et NFS | Ajouter un bucket et un second montage GCS Fuse sans perdre le montage du datastore, et prouver que vos surveillances survivent à une nouvelle révision |
| Lab 12 — Backend de base de données | Confirmer que l'application n'a pas de base de données, et contrôler quelle variable transporte l'URL du service dans les notifications |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation et un job planifié qui rapporte la taille du datastore à partir du bucket de stockage |
| Lab 14 — Observabilité et santé | Ajuster les sondes, créer un test de disponibilité pertinent pour un service toujours actif, et ajouter une stratégie d'alerte personnalisée |
| Lab 23 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit détaillée et tenter d'établir un périmètre VPC-SC, en vérifiant s'il a réellement été créé |
