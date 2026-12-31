---
title: "Wallos sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Wallos sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Wallos_CloudRun.md @ ce7fdd13 sha256:ce70bc3af2f7 -->

# Wallos sur Cloud Run — Guide de lab {#wallos-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Wallos_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 20 à 30 minutes, dont la majeure partie passée à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 6 à 7 heures.

Wallos est un gestionnaire d'abonnements et de dépenses récurrentes auto-hébergé : il enregistre les abonnements récurrents, convertit leurs prix d'une devise à l'autre et envoie des notifications de renouvellement. C'est une application pure PHP 8.3 + php-fpm servie par nginx sur le port 80, dotée d'un démon cron toujours actif à l'intérieur du conteneur pour ses tâches planifiées. Le module **Wallos on Cloud Run** déploie l'image tierce préconstruite `bellamy/wallos` (il n'existe pas d'image officielle du projet Wallos ; le module la met en miroir dans Artifact Registry au lieu de la builder) sous la forme d'un service Cloud Run v2 unique (gen2). Wallos n'a **pas de base de données SQL** : il conserve tout — utilisateurs, abonnements, paramètres — dans un fichier SQLite intégré situé sous `/var/www/html/db`, que le module place sur le partage **NFS** partagé (`enable_nfs = true`, `nfs_mount_path = "/var/www/html/db"`). Les logos des fournisseurs importés par les utilisateurs vont dans `/var/www/html/images/uploads/logos`, qui est un bucket Cloud Storage monté avec GCS Fuse (`gcs-$SERVICE-uploads`). Cette séparation est délibérée : SQLite nécessite un verrouillage de fichiers, ce que fournit NFS et non GCS Fuse, tandis que les logos sont des écritures de fichiers complets que le stockage d'objets gère bien. Exactement une instance s'exécute à tout moment (`min_instance_count = max_instance_count = 1`) avec le vCPU toujours alloué, car le démon cron ne tourne que tant qu'une instance existe et que le fichier SQLite n'a qu'un seul écrivain. Il s'agit d'une surcouche légère : les éléments spécifiques à Wallos (image, script de démarrage, port, les deux montages, les sondes) proviennent de la configuration de l'application Wallos partagée, qui crée **un secret** (le mot de passe du premier administrateur) et **aucun job d'initialisation**. Tout le reste — réseau, identité, sécurité et surveillance — provient du socle App_CloudRun.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités propres de Wallos. C'est de nombreux labs en un : tout le monde déploie et vérifie un socle de base, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployez un socle de base avec les valeurs par défaut et vérifiez-le, y compris la connexion en tant qu'administrateur. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numérotés par groupe (Lab 4 = Groupe 4). Après le socle de base, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son durée, son coût et ses prérequis, puis vous guide à travers configuration → apply → vérification → exploration → retour arrière. Trois groupes (7, 9 et 12) concernent principalement une base de données SQL que cette application n'a pas ; ces labs montrent ce que font les garde-fous à la place.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Wallos avec les valeurs par défaut, se connecter en tant qu'administrateur et trouver toutes les ressources créées | 20–30 min | Socle | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Wallos sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage et la description de l'application, épingler `application_version` et tracer l'image et la révision nouvellement mises en miroir | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire et comprendre pourquoi Wallos exécute exactement une instance toujours active avec le CPU toujours alloué | 20–30 min | Déjà toujours actif | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant Wallos | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et dans Secret Manager, observer le déplacement automatique d'une variable nommée comme un identifiant vers Secret Manager, et étiqueter/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Voir ce que fait le groupe de sauvegarde pour une application sans base de données SQL, voir ce qu'un import de sauvegarde fait sur un site en cours d'exécution, et copier le bucket des logos | 15–20 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Voir le plan refuser du SQL personnalisé et identifier le serveur NFS qui héberge la base de données Wallos | 10–15 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Wallos, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Lire les montages NFS et GCS Fuse, ajouter un bucket et prouver que la base de données Wallos survit à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirmer depuis le service en cours d'exécution que Wallos n'a pas de base de données Cloud SQL, et voir le plan refuser la rotation des mots de passe | 10–15 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation et un job planifié qui rapporte la taille de la base de données Wallos sur NFS | 25 min | Petit | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Wallos, créer un test de disponibilité (uptime check) sur un chemin qui renvoie 200 et ajouter une politique d'alerte personnalisée | 20 min | Petit | Aucune |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de logs) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Wallos depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée par le module — y compris le partage NFS qui héberge la base de données SQLite.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket ou la politique déployé.
- Expliquer pourquoi la base de données SQLite réside sur NFS plutôt que dans un bucket, et pourquoi Wallos exécute exactement une instance toujours active.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des labs de fonctionnalités — sont modifiés par la suite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Le module nomme le service `<application_name><tenant_id><8-character hash>` (par exemple
`walloscra1b2c3d4`), et les ressources associées à l'application prennent ce nom en suffixe : les buckets sont `gcs-$SERVICE-uploads` et
`gcs-$SERVICE-db`. La Tâche 1 définit `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les entrées indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Modifications sans risque vs avec risque.** Les champs marqués comme sûrs (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non marqué** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non marqués sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au moment du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de sécurité qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un lab ultérieur s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste présente sur le formulaire ; pensez donc à répéter vos entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Vérifiez en relisant l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'point de terminaison. Les tests de groupe sur ce module ont révélé que plusieurs paramètres s'appliquaient proprement sans pour autant avoir d'effet ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Wallos (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme met en miroir l'image préconstruite `bellamy/wallos` dans Artifact Registry, crée les
   deux buckets (`uploads` et `db`), trouve le serveur NFS partagé et démarre le service avec le
   partage NFS sur `/var/www/html/db` et le bucket `uploads` sur
   `/var/www/html/images/uploads/logos`. Elle crée également un secret, qui contient le premier mot de passe
   administrateur. Il n'y a pas de base de données Cloud SQL ni de job d'initialisation, le premier déploiement est donc rapide :
   comptez environ **5 à 10 minutes**, voire plus si `Services_GCP` doit être provisionné au préalable.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de
   fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~wallos" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

La ligne de base avec les valeurs par défaut : 1 vCPU / 1 Gio, **une instance toujours active et jamais plus d'une** (`min_instance_count = max_instance_count = 1`), CPU toujours alloué
(`cpu_always_allocated = true`, ce qui signifie que l'instance est facturée 24h/24), gen2, trafic public entrant
(`ingress_settings = "all"`), port 80, sondes de démarrage HTTP et sondes de vivacité sur `/`, partage NFS sur
`/var/www/html/db`, `gcs-$SERVICE-uploads` monté sur `/var/www/html/images/uploads/logos`, et aucun
Cloud SQL, Redis ou secret. Le bucket `gcs-$SERVICE-db` est créé mais **non** monté
(`enable_gcs_db_volume = false` ; voir le Lab 11).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées. (ex. : 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (ex. : prod, dev, t1) — la limite est imposée par la règle des 30 caractères maximum de GCP pour l'ID de compte de service. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (ex. : 'us-central1'). Utilisé comme valeur de repli lorsque la découverte réseau ne parvient pas à déterminer la région. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que le service répond, et lisez le corps de la réponse plutôt que de vous fier uniquement au code d'état :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"          # expect 200
   curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
   curl -s "$SERVICE_URL/" | grep -c -E "Fatal error|Warning:|Uncaught|database is locked"   # expect 0
   ```

   `/` est le chemin appelé par les deux sondes ; Wallos ne dispose pas d'endpoint de santé dédié (nginx répond
   à `/health` par une erreur 404). L'exécution du 10-09-2026 a renvoyé un code 200 avec le titre
   *Wallos - Subscription Tracker* et aucune de ces chaînes d'erreur. La vérification du corps de la réponse est importante ici : un
   précédent déploiement de Wallos avait répondu par un code 200 contenant une erreur fatale PHP dans la page.

2. **Connectez-vous en tant qu'administrateur.** Au démarrage, avant que le site ne soit public, le conteneur crée
   l'utilisateur `admin` (e-mail `admin@example.com`) avec un mot de passe généré. Les sorties (**Outputs**)
   du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que `admin` avec ce mot de passe. Vous pourrez ensuite le modifier
   dans Wallos. Le compte est stocké dans la base de données SQLite sur NFS.

3. Vérifiez ce que le module a attribué au conteneur :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print('image', c['image']); print('port', c['ports'][0]['containerPort']); \
   print('mounts', [(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); \
   print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   ```

   Attendu : une copie Artifact Registry de `bellamy/wallos` ; le port `80` ; un volume NFS sur
   `/var/www/html/db` et le volume GCS `uploads` sur `/var/www/html/images/uploads/logos` ;
   `minScale` et `maxScale` tous deux à `1` ; `cpu-throttling` `false`.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Wallos sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir le fonctionnement de la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Temps :** 20 à 25 min · **Coût :** nul · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) ne peut pas l'activer seul.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs bénéficiant d'un accès IAM et des notifications d'alerte de surveillance. (par ex. ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Paires clé-valeur de libellés appliquées à toutes les ressources. (par ex. &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé du tenant cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux propres secrets, buckets et jobs de cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et que celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telle qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours d'exécution peut perturber une application qui reposait sur les attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une politique de refus IAM (IAM deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé du tenant perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est activé : celui ou celle qui la déploie, ainsi que les administrateurs de secours (break-glass). (par ex. ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "finance" } # lowercase keys/values
dedicated_service_account_id = "wallos-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: wallos-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~wallos-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-db" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Wallos still works under the new identity (the NFS share and the uploads bucket are reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du tenant : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de toutes les applications du tenant ; le compte dédié est limité aux secrets de cette application, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Le seul secret propre à Wallos est le mot de passe du premier administrateur. Lisez la politique IAM du bucket des téléversements pour observer l'attribution par bucket : `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-uploads"`.
- **Barrière (guide pas à pas en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui effectue le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'exécution échoue au moment de la génération du plan** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération lors d'une période creuse. Le fait de vider ce champ ramène Wallos sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; ce n'est pas le cas du compte partagé du tenant.
- `support_users` représente de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

La réversion du compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par l'apply. Vérifié sur App_CloudRun (le groupe 2 correspond au code du socle (Foundation) appelé à l'identique par ce module).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et le versionnage de l'application, et suivre la répercussion d'un changement de version jusqu'à une image mise en miroir et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · épingler `application_version` à un tag d'image précis et observer le déploiement d'une nouvelle révision · identifier le nom qui ne doit jamais changer.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** le tag exact souhaité, issu de la liste des tags `bellamy/wallos` sur Docker Hub.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"wallos"` | **No** | Identifiant interne du service Wallos. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et contenir de 1 à 20 caractères alphanumériques minuscules ou des tirets. (par ex. 'wallos', 'wallos-prod') |
| `application_display_name` | `"Wallos"` | Yes | Nom lisible par l'humain affiché dans l'interface de la plateforme et la console Cloud Run. (par ex. 'Wallos') |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif du déploiement. (par ex. 'Suivi des abonnements et des dépenses récurrentes') |
| `application_version` | `"latest"` | Yes | Tag de version de l'image Docker de Wallos. Utilisez 'latest' pour la version la plus récente ou épinglez une version spécifique. (par ex. 'latest', 'v1.9.0') |

Le nom d'affichage et `description` sont des textes de formulaire et des libellés : `description` met à jour la configuration partagée ainsi que la description du service, et ne modifie en rien le fonctionnement de Wallos. `application_version` est le tag de l'image. Wallos est **préconstruit** (prebuilt), de sorte qu'un changement de version n'exécute pas Cloud Build ; le socle (foundation) met `bellamy/wallos:<tag>` en miroir dans Artifact Registry et y déploie une nouvelle révision.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Wallos (lab)"                          # free text, safe to change any time
description              = "Lab walkthrough of the Wallos module"
application_version      = "<exact-tag>"                            # was "latest"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** (update) en mode avancé. Le changement de version met en miroir le nouveau tag (en une ou deux minutes) et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est détruit, et la base de données SQLite sur NFS est réutilisée par la nouvelle révision.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# The image now carries your tag (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
```

Connectez-vous comme à la tâche 2 : le compte est toujours présent, car la base de données réside sur le partage NFS et non dans la révision. Vérifié sur Homepage_CloudRun (exécuté le 18-11-2026 à titre représentatif) pour le chemin de mise en miroir et de déploiement préconstruit ; la persistance du compte lors d'une nouvelle révision a été mesurée sur ce module lors de l'exécution du 10-09-2026.

#### Pour aller plus loin {#explore-further-1}

- Laissez `application_version = "latest"` et relancez un apply : le tag ne change pas, il est donc impossible de déterminer ce qui s'exécute d'après le tag. Lisez plutôt le **condensé (digest)** de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Relancez un apply avec la *même* version : aucune nouvelle révision n'est créée — une nouvelle image nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource, y compris dans le répertoire NFS propre au déploiement ; une modification crée un service flambant neuf doté d'une base de données vide, tout en rendant orphelines ou en détruisant les anciennes ressources.
- `application_name` plus `tenant_id` doivent respecter la limite de 63 caractères pour le nommage — une vérification au moment du plan rejette les noms trop longs.
- Passer à un tag plus ancien que celui qui a écrit la base de données en dernier peut amener Wallos à lire un schéma qu'il ne connaît pas. Copiez d'abord la base de données (le lab 13 indique comment y accéder).

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Wallos"`, la description par défaut et `application_version = "latest"`, ou conservez votre tag épinglé.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Wallos et comprendre pourquoi ses paramètres de mise à l'échelle sont fixés à une seule instance toujours active.

**Vous allez :** augmenter le CPU/la mémoire et le délai d'expiration des requêtes · lire les annotations de mise à l'échelle et d'allocation CPU · voir quels champs d'exécution sont dynamiques et quels changements casseraient silencieusement Wallos.
**Durée :** 20–30 min · **Coût :** la configuration de référence est déjà toujours active (une instance avec un CPU toujours alloué est facturée en continu) ; une taille plus grande coûte proportionnellement plus cher · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support (secrets, stockage, IAM) sans déployer Wallos. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. (ex. : '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Wallos est une application PHP 8.3 + php-fpm standard dotée d'un démon cron toujours en cours d'exécution ; 512Mi-1Gi couvrent largement les workers web ainsi que les 8 tâches planifiées intégrées. (ex. : '512Mi', '1Gi') |
| `min_instance_count` | `1` | Oui | CRITIQUE : DOIT rester à 1 — ne pas mettre à l'échelle à zéro. Wallos exécute un véritable démon cron toujours actif (8 tâches planifiées intégrées : rafraîchissement des taux de change, notifications de renouvellement, interrogation de vérification des e-mails toutes les 2 minutes, etc.) qui ne s'exécute que lorsqu'une instance est active. Une mise à l'échelle à zéro arrête silencieusement chaque tâche planifiée sans erreur — les notifications de renouvellement cessent simplement d'arriver. (ex. : 1) |
| `max_instance_count` | `1` | Oui | CRITIQUE : DOIT rester à 1 — ne pas dépasser une seule instance. La base de données SQLite de Wallos ne prend pas en charge l'accès en écriture multiple, et le montage GCS FUSE sous-jacent n'est sûr que pour un seul rédacteur ; une deuxième instance concurrente risque de corrompre la base de données. (ex. : 1) Au plus un conteneur s'exécute, même avec une valeur supérieure. |
| `container_port` | `80` | Oui | Port TCP sur lequel le conteneur Wallos écoute. Cloud Run achemine le trafic HTTP entrant vers ce port. Par défaut à 80 (écouteur HTTP de Wallos). (ex. : 80) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une seule requête avant de renvoyer un délai d'attente (timeout) 504. Plage valide : 0–3600. (ex. : 300) |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource du service Cloud Run. (ex. : &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run. (ex. : &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur Wallos dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour les déploiements canary ou bleu-vert. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le HTTP/1.1 standard, ou 'h2c' pour le HTTP/2 en texte clair. Wallos sert du HTTP/1.1 brut, 'http1' est donc correct. (ex. : 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non applicable — Wallos n'a pas de base de données Cloud SQL. |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine la source de l'image du conteneur. Wallos déploie bellamy/wallos, une véritable image tierce préconstruite — aucun Dockerfile ni étape Cloud Build n'est nécessaire, cette valeur est donc définie par défaut sur 'prebuilt'. Doit être transmise au module socle (et non simplement déclarée), sous peine de voir la valeur par défaut du socle ('custom') l'emporter silencieusement et déclencher un build à partir de la source sans Dockerfile. (ex. : 'prebuilt' ou 'custom') |
| `cpu_always_allocated` | `true` | Oui | Lorsque cette valeur est à true, le conteneur Cloud Run se voit allouer du CPU à tout moment, et pas seulement pendant le traitement des requêtes. Wallos exécute un véritable démon cron toujours actif (8 tâches planifiées intégrées — rafraîchissement des taux de change, notifications de renouvellement, interrogation de vérification des e-mails toutes les 2 minutes, etc.) qui a besoin de cycles CPU entre les requêtes pour s'exécuter réellement. Défini par défaut sur TRUE ici (remplaçant la valeur par défaut du socle App_CloudRun de false / facturation basée sur les requêtes) — ne définissez pas sur false, sous peine de voir le démon cron être bridé à presque zéro et les tâches planifiées cesser silencieusement de s'exécuter. |

Pourquoi les valeurs par défaut sont ce qu'elles sont, d'après les descriptions du module : le démon cron de Wallos s'exécute **à l'intérieur** du conteneur (rafraîchissement des taux de change, notifications de renouvellement, interrogation de vérification des e-mails toutes les deux minutes et plus encore), il ne s'exécute donc que lorsqu'une instance existe — d'où `min_instance_count
= 1` — et le module maintient le CPU alloué entre les requêtes afin que ces tâches ne soient pas bridées. La base de données SQLite possède un rédacteur unique, d'où `max_instance_count = 1`. `container_port` est transmis par le wrapper et doit rester 80. `cloudsql_volume_mount_path` n'a rien à monter : le wrapper définit en dur `enable_cloudsql_volume = false`.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU
memory_limit         = "2Gi"     # the module describes 512Mi–1Gi as enough; this is headroom
timeout_seconds      = 600
service_labels       = { tier = "finance" }
service_annotations  = { "lab/owner" = "<your-email>" }
# leave min_instance_count = 1, max_instance_count = 1 and cpu_always_allocated = true
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre libellé et votre annotation. Vérifié sur App_CloudRun et Odoo_CloudRun (les champs d'exécution font partie du code du socle) ; le `minScale`/`maxScale` de 1 et une révision basée sur NFS ont été relus sur ce module lors de l'exécution du 10/09/2026.

#### Pour aller plus loin {#explore-further-2}

- **La répartition du trafic** fonctionne comme dans les labs de référence (`traffic_split` avec une entrée `LATEST` et une entrée `REVISION` dont la somme est 100), mais réfléchissez bien avant de l'utiliser ici : une répartition maintient **deux révisions actives en même temps**, ce qui signifie que deux copies du démon cron de Wallos s'exécutent (notifications en double) et que deux processus écrivent dans le même fichier SQLite sur NFS. Ne l'essayez que sur un déploiement de lab et revenez-en rapidement.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.
- La description du module indique que `cpu_always_allocated = false` briderait le démon cron au point d'arrêter l'exécution des tâches planifiées. Cela n'a **pas été mesuré** sur Wallos ; sur un autre module toujours actif, un minuteur léger a continué de tourner sous un CPU basé sur les requêtes, considérez donc cette affirmation comme plausible plutôt que prouvée, et conservez la valeur par défaut.

#### Points de vigilance {#watch-out-for-2}

- **`min_instance_count = 0` arrête silencieusement chaque tâche planifiée** dès que Cloud Run supprime l'instance inactive (environ 15 minutes après la dernière requête) : aucune notification de renouvellement n'est envoyée et rien ne signale d'erreur. `cpu_always_allocated = true` n'empêche pas cela — il régit le CPU tant qu'une instance existe, et non le fait qu'une instance existe.
- **`max_instance_count` supérieur à 1** permet à deux instances d'écrire simultanément dans l'unique fichier SQLite.
- `container_port` doit rester 80 — nginx écoute sur ce port dans l'image.
- `execution_environment = "gen1"` est refusé au moment du plan lorsqu'un volume NFS ou GCS est monté, et Wallos possède toujours les deux.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "1Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière crée une révision supplémentaire. L'instance reste toujours active, comme dans la configuration de référence.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Wallos et exiger une connexion Google avant qu'une personne ne voie la page de connexion de Wallos.

**Vous allez :** restreindre l'ingress et observer la différence avec une 404, choisir un mode d'egress, configurer (ou appliquer) l'IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. Utilisez 'all' pour un accès public via Internet (nécessaire pour accéder directement à l'interface web), 'internal' pour un accès réservé au VPC, ou 'internal-and-cloud-load-balancing' derrière un équilibreur de charge. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé par le VPC. Utilisez 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918 ou 'ALL_TRAFFIC' pour un routage VPC complet. |
| `enable_iap` | `false` | **Non** | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via l'IAP (par ex. ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via l'IAP (par ex. ['group:engineering@example.com']). |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de stockage ; le partage NFS et le bucket de téléchargements restent montés.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/` renvoie 200. Vérifié sur App_CloudRun et Odoo_CloudRun (l'ingress, l'egress et l'IAP relèvent du code du socle). Le propre service de tâches cron de Wallos continue de s'exécuter pendant que l'URL est fermée : il tourne à l'intérieur de l'instance et effectue uniquement des appels sortants.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Wallos.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant toute modification. C'est voulu : activer l'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Wallos inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Wallos (recherches de taux de change, e-mails et autres canaux de notification) via Cloud NAT. Vérifiez que le service renvoie toujours 200. Le partage NFS possède une adresse privée et est atteint via le VPC dans les deux modes.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = ingress interne ; page `Error 404 (Not Found)!!1` de Google = autorisation d'invoqueur manquante ; page 404 propre à nginx = chemin incorrect.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du lab 10.
- L'IAP ajoute une connexion en amont de Wallos ; Wallos exige toujours sa propre authentification derrière lui.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Désactiver l'IAP restaure la liaison d'invoqueur public.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair, référencer un secret Secret Manager existant, observer la conversion d'une variable en clair portant un nom d'identifiant en secret, et ajouter une annotation personnalisée ainsi que des labels au service.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run (par ex. &#123; FB_LOG_LEVEL = "info" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) vers Secret Manager et l'injecte sous forme de secret portant le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création d'un secret avant de continuer. Permet à la réplication globale de Secret Manager de se terminer. Plage valide : 0–300 (par ex. 30). |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (par ex. '2592000s' pour 30 jours). |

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

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec : les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez le secret `LAB_PASSWORD` créé par le module à l'étape 3 avec `gcloud secrets describe <that-secret-name> --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour voir la vérification du format au moment du plan. (Wallos ne possède pas de secret de base de données propre à inspecter.)
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` programme uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, puis effectuez un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre le rôle de ce groupe pour une application sans base de données SQL, voir ce que fait l'import d'une sauvegarde sur un site en cours d'exécution et copier la partie de l'état de Wallos qui réside dans un bucket.

**Vous allez :** trouver le job de sauvegarde de fichiers et son planificateur · soumettre un import de sauvegarde et lire l'erreur du job · copier le bucket des logos vers un bucket de sauvegarde daté.
**Durée :** 15–20 min · **Coût :** faible (une copie du bucket) · **Prérequis / configuration externe :**
aucune.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron pour les sauvegardes automatisées en UTC. Laissez vide pour désactiver (ex. : '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de rétention des fichiers de sauvegarde dans le bucket de sauvegarde GCS (ex. : 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de sauvegarde unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant l'activation. |
| `backup_source` | `"gcs"` | **Non** | Système source pour l'import de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive (ex. : 'gcs'). |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde (ex. : 'tar'). |
| `backup_file` | `"backup.sql"` | **Non** | Nom de fichier de la sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, et non un URI gs:// : le module construit lui-même l'URI. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

Rôle de ces éléments d'après le code :

- Le job `db-export` du socle sauvegarde une **base de données Cloud SQL**, et Wallos n'en a aucune (`database_type = "NONE"` dans la configuration partagée et sur le formulaire). Comme le site possède un dossier sur le disque partagé et ses propres buckets, le socle crée à la place le job `$SERVICE-files-export`, et le planificateur `$SERVICE-backup-schedule` le lance à `backup_schedule`. Chaque exécution écrit `backups/backup-<time>.tar.gz` dans le bucket `gcs-$SERVICE-backups` : `nfs_files/` contient chaque fichier du dossier du site, lu pendant que Wallos tourne (comme après une coupure de courant), et `sqlite_copies/` contient une copie vérifiée de chaque fichier SQLite. Les deux buckets sont copiés vers `files/db/` et `files/uploads/` du bucket de sauvegardes. `backup_retention_days` correspond à la durée de conservation de ses archives par le job : une fois qu'une nouvelle archive est complète, il supprime celles qui sont plus anciennes que ce nombre de jours, tout en conservant toujours les trois plus récentes.
- `enable_backup_import = true` n'est plus refusé au moment du plan. La mise à jour crée le job `$SERVICE-files-import` et l'exécute. Il restaure une archive du job de sauvegarde de fichiers, et ce uniquement dans un nouveau site dont le dossier ne contient aucun fichier.

#### Étape 1 — Configurer {#step-1--configure-5}

Soumettez un import sur ce site en cours d'exécution pour le voir s'arrêter :

```hcl
enable_backup_import = true
backup_source        = "gcs"
backup_file          = "backup.sql"   # not an archive of the files backup job
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Avant que la sauvegarde de fichiers n'existe, le plan refusait cette action (`enable_backup_import = true
requires database_type to be set to a valid database engine (not "NONE")`). Désormais, la mise à jour crée le job `$SERVICE-files-import` et l'exécute. `backup.sql` n'est pas une archive du job de sauvegarde de fichiers, et le dossier de ce site contient déjà des fichiers, donc le job s'arrête avec une erreur et ne modifie rien, ce qui fait échouer la mise à jour. Restaurez dans un nouveau site tel que décrit dans le [guide App_CloudRun](../modules/App_CloudRun.md). *Lu à partir du code du socle (`App_CloudRun/files_backup.tf` et ses deux scripts) ; non exécuté sur Wallos.*

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
# The files backup job and its scheduler
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (and no …-db-export job)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Copiez à présent ce qui se trouve *effectivement* dans un bucket — les logos importés :

```bash
STAMP=$(date -u +%Y%m%d-%H%M)
gcloud storage buckets create "gs://$SERVICE-backup-$STAMP" --project="$PROJECT" --location="$REGION"
gcloud storage cp -r "gs://gcs-$SERVICE-uploads/*" "gs://$SERVICE-backup-$STAMP/" || echo "no logos uploaded yet"
gcloud storage ls "gs://$SERVICE-backup-$STAMP/"
```

La protection du plan qui refusait un import avec `database_type = "NONE"` s'appliquait avant l'existence de la sauvegarde de fichiers ; le job de sauvegarde de fichiers et son planificateur relèvent du *code uniquement* sur Wallos — fiez-vous aux deux commandes de liste ci-dessus plutôt qu'à cette phrase.

#### Pour aller plus loin {#explore-further-5}

- La base de données SQLite se trouve sur NFS, ce que `gcloud storage` ne peut pas atteindre. Le job de sauvegarde de fichiers monte le partage en lecture seule et place une copie vérifiée du fichier dans son archive. Le lab 13 présente un job personnel qui monte le même partage et lit le fichier.

#### Points de vigilance {#watch-out-for-5}

- La sauvegarde de la base de données Wallos est l'archive de `$SERVICE-files-export`. Elle date de la dernière exécution ; vérifiez que les exécutions du job réussissent avant d'y placer de vraies données.
- Ne copiez pas le fichier SQLite pendant que Wallos y écrit : une simple copie de fichier au milieu d'une transaction peut produire une sauvegarde illisible.
- La suppression du déploiement supprime `gcs-$SERVICE-uploads` ainsi que tout son contenu (`force_destroy`).
  Votre bucket de sauvegarde vous appartient et n'est pas supprimé avec lui.

#### Rétablir {#revert-5}

```hcl
enable_backup_import = false
```

Supprimez le bucket de sauvegarde lorsque vous n'en avez plus besoin :
`gcloud storage rm -r "gs://$SERVICE-backup-$STAMP"`.

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer l'autorisation binaire (Binary Authorization) pour le service, voir ce qu'elle fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et relire le paramètre depuis le service et ses composants associés · observer une protection au moment du plan sur les options Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (autorisation binaire) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour la CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portée `repo`, `admin:repo_hook`), soit un ID d'installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (ex. : 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD vers un pipeline managé Google Cloud Deploy. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique d'autorisation binaire du projet. Cela ne bloque rien par défaut : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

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

Attendez-vous à trouver un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche.

#### Pour aller plus loin {#explore-further-6}

- **Garde-fous.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien par défaut.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement pré-construit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le token GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** voir le plan refuser les scripts SQL personnalisés sur une application sans base de données SQL, et comprendre les
> deux paramètres de découverte NFS de ce groupe — qui, pour Wallos, déterminent l'emplacement de la base de données.

**Vous allez :** soumettre une configuration SQL personnalisée et lire l'erreur du plan · trouver le serveur
et le répertoire NFS qui hébergent `/var/www/html/db`.
**Durée :** 10 à 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécuter des scripts SQL personnalisés depuis un bucket GCS. Ne s'applique pas à Wallos (pas de base de données SQL). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Ne s'applique pas à Wallos. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans GCS. Ne s'applique pas à Wallos. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL en tant qu'utilisateur root. Ne s'applique pas à Wallos. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour l'auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée. (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`nfs_instance_name` et `nfs_instance_base_name` sont transmis au socle et jouent ici un rôle clé,
car `enable_nfs = true` et le partage constituent la base de données de Wallos. Un champ `nfs_instance_name` vide
permet de découvrir automatiquement le serveur NFS partagé fourni par `Services_GCP` ; un nom épingle une VM spécifique ; et
`nfs_instance_base_name` nomme la VM que le socle crée lui-même uniquement lors d'un
déploiement autonome sans `Services_GCP`. Chaque déploiement dispose de son propre répertoire sur le serveur.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-uploads"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. La mise à jour échoue lors de l'étape de **plan** avec `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# expect nothing: no custom-SQL job was created

# Which NFS server and directory the revision mounts at /var/www/html/db
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; v=json.load(sys.stdin)['spec']['template']['spec'].get('volumes', []); print([x['nfs'] for x in v if 'nfs' in x])"
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,zone,networkInterfaces[0].networkIP)"
```

Attendez-vous à ce que le job SQL personnalisé soit absent, et à ce qu'un volume NFS dont le champ `server` correspond à l'une des VM NFS
et dont le champ `path` est un répertoire propre au déploiement (l'exécution du 2026-09-10 a enregistré
`/share/<service-name>`) soit présent. Cette protection fait partie du code du socle (`App_CloudRun/validation.tf`) ; le
job SQL personnalisé en lui-même est vérifié sur Odoo_CloudRun,
qui dispose d'une base de données pour l'exécuter.

#### Points de vigilance {#watch-out-for-7}

- **Ne modifiez pas `nfs_instance_name` sur un déploiement en cours d'exécution.** Cela déplace le point de montage vers un autre
  serveur, où le répertoire de ce déploiement est vide : Wallos démarre alors sur une base de données vide,
  vos comptes et abonnements semblent avoir disparu, et l'ancien fichier est laissé sur l'ancien serveur.

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Wallos derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder
à Wallos sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (l'obtention du certificat prend la plus grande partie du temps) · **Coût :** oui — une règle de transfert
mondiale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration
externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS mondial. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. (par ex., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. (par ex., ['wallos.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor est défini sur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. (par ex., true) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (par ex., 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes
supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Wallos through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE ainsi qu'un bannissement basé sur le débit, et les deux
URL de sonde renvoient **403**. Vérifié sur App_CloudRun et Odoo_CloudRun (l'équilibreur de charge, les règles WAF, le basculement du trafic entrant et la protection CDN font partie du code du socle) ; non exécuté sur Wallos.

#### Pour aller plus loin {#explore-further-7}

- **Domaine personnalisé :** créez un enregistrement `A` pour `wallos.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["wallos.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Vérifiez le comportement du CDN sur une ressource statique référencée par la page de connexion (récupérez-en une depuis
  `curl -s "https://$LB_HOST/"`) avec `curl -sI <asset-url> | grep -i -E "age|cache"` lors de requêtes
  répétées.
- `enable_cdn = true` avec Cloud Armor désactivé provoque l'échec du plan ; essayez de l'activer pour observer la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes à se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, l'URL `run.app` est fermée ; connectez-vous à Wallos via le
  nom d'hôte de l'équilibreur de charge. Les liens absolus que Wallos intègre dans ses notifications n'ont pas été mis à jour
  avec le nouveau nom d'hôte.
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
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous auriez créé.

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** comprendre où Wallos conserve son état, ajouter un bucket et le monter sans perturber les deux points de montage du module, et prouver que la base de données SQLite est persistante.

**Vous allez :** consulter les points de montage NFS et GCS Fuse · ajouter un bucket et un deuxième point de montage GCS Fuse · effectuer un test d'écriture, redémarrage et lecture sur la base de données Wallos.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été utilisées dans un enregistrement.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | `[]` | **Non** | Buckets GCS supplémentaires à provisionner. Les buckets de la base de données Wallos (`db`) et des imports (`uploads`) sont créés automatiquement. |
| `enable_nfs` | `true` | **Non** | Provisionne/découvre un serveur NFS partagé et le monte dans le service Cloud Run à nsf_mount_path. Nécessite l'environnement d'exécution gen2. Wallos définit cette valeur par défaut à true et monte sur /var/www/html/db : Wallos y conserve son état dans une base de données SQLite intégrée, et GCS FUSE ne peut pas fournir les verrouillages consultatifs POSIX dont SQLite a besoin. Confirmé en production (2026-07-28) avec la base de données sur un volume GCS — chaque chargement de page échouait avec l'erreur 'SQLite3::query(): Unable to execute statement: database is locked in /var/www/html/includes/checkuser.php', suivie d'une erreur fatale 'Call to a member function fetchArray() on false'. NFS implémente de véritables sémantiques de renommage, fsync et verrouillage que la couche de traduction de stockage d'objets de GCS FUSE ne prend pas en charge, ce qui le rend sûr pour le mode par défaut DELETE/rollback-journal de SQLite. Même résolution que pour Grocy_CloudRun. |
| `nfs_mount_path` | `"/var/www/html/db"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Wallos code en dur le répertoire de sa base de données SQLite à /var/www/html/db sans variable d'environnement de substitution de chemin, il prend donc cette valeur par défaut — ne le modifiez pas à moins que le chemin des données de l'image amont ne change. |
| `enable_gcs_db_volume` | `false` | **Non** | Monte un bucket GCS FUSE dans le répertoire de la base de données SQLite de Wallos (/var/www/html/db). Par défaut à FALSE : GCS FUSE ne peut pas supporter le verrouillage de SQLite, ce qui fait échouer chaque page avec l'erreur 'database is locked' (voir enable_nfs). La base de données est servie depuis NFS à la place. Ne l'activez (true) que si vous avez remplacé le backend SQLite. |
| `enable_gcs_uploads_volume` | `true` | **Non** | Monte un bucket GCS FUSE dans le répertoire des logos importés de Wallos (/var/www/html/images/uploads/logos). Activé par défaut — il s'agit d'écritures de fichiers entiers simples sans besoin de verrouillage, le stockage d'objets convient donc parfaitement, contrairement au répertoire de base de données ci-dessus. |
| `gcs_volumes` | `[]` | **Non** | Buckets GCS à monter en tant que volumes du système de fichiers via GCS Fuse. Les volumes de la base de données Wallos (`db`) et des imports (`uploads`) sont ajoutés automatiquement. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneur dans Artifact Registry. |

Comment les points de montage de Wallos sont configurés (configuration partagée et wrapper) :

- **`enable_nfs` + `nfs_mount_path`** placent le partage NFS partagé sur `/var/www/html/db`, le répertoire que Wallos code en dur pour son fichier SQLite. C'est la garantie de persistance du module pour tout ce que Wallos stocke.
- **`enable_gcs_db_volume`** (par défaut `false`) monterait `gcs-$SERVICE-db` au même `/var/www/html/db`. La description de la variable indique pourquoi elle est désactivée : avec la base de données sur GCS Fuse, chaque page échouait avec l'erreur `database is locked` (confirmé en production le 2026-07-28), car GCS Fuse ne fournit pas le verrouillage de fichiers dont SQLite a besoin. Le bucket `db` est toujours créé ; lorsqu'il est désactivé, il reste inutilisé.
- **`enable_gcs_uploads_volume`** (par défaut `true`) monte `gcs-$SERVICE-uploads` sur `/var/www/html/images/uploads/logos` — écritures d'images de fichiers entiers, que le stockage d'objets gère correctement.
- **Vos entrées `gcs_volumes` sont ajoutées aux points de montage du module.** Seule une entrée nommée `uploads` remplace le point de montage des logos, n'utilisez donc pas ce nom : avec un autre chemin, les nouveaux logos atterriraient sur le propre disque de l'instance et disparaîtraient lors de la révision suivante. Le nom `db` appartient au module de la même manière. Lu à partir du code, non mesuré.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },   # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Apply {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect the NFS volume at /var/www/html/db, gcs-$SERVICE-uploads at
# /var/www/html/images/uploads/logos, and gcs-$SERVICE-media at /mnt/gcs-media
```

**Écriture, redémarrage et lecture sur la base de données.** Dans Wallos, ajoutez un abonnement (n'importe quel nom et prix). Forcez ensuite une nouvelle révision et lisez-le :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Reconnectez-vous : votre compte et l'abonnement doivent toujours être présents. L'exécution du 2026-09-10 a fait exactement cela avec un utilisateur enregistré — nouvelle révision `00002`, et l'utilisateur s'est authentifié avec succès — ce qui prouve que la base de données se trouve sur le partage et non dans le conteneur. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.) Les mécanismes de bucket et de point de montage sont vérifiés sur Odoo_CloudRun.

#### Pour aller plus loin {#explore-further-8}

- Importez un logo personnalisé pour un abonnement dans Wallos, puis listez le bucket des imports : `gcloud storage ls "gs://gcs-$SERVICE-uploads/"`. Le fichier doit y apparaître ; cela n'a pas été vérifié lors d'une exécution enregistrée.
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-uploads" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- **Ne définissez pas `enable_gcs_db_volume = true`** lorsque `enable_nfs = true` : les deux se monteraient sur `/var/www/html/db`. Même avec NFS désactivé, la base de données sur GCS Fuse reproduit l'échec `database is locked` enregistré sur chaque page.
- **Ne désactivez pas `enable_nfs` et ne déplacez pas `nfs_mount_path`.** Sans le partage, le fichier SQLite réside sur le propre disque de l'instance et est perdu à chaque nouvelle révision — Wallos a l'air opérationnel, mais seul l'utilisateur `admin` avec le mot de passe généré existe.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy` est défini sur true par défaut). Le propre bucket `uploads` du module ne figure pas dans cette liste ; il est fourni par la configuration partagée.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et son point de montage. Le propre point de montage `uploads` du module est conservé.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** confirmer à partir du service en cours d'exécution que Wallos n'a pas de base de données Cloud SQL, et voir le plan refuser la rotation des mots de passe.

**Vous allez :** consulter les variables de base de données et les volumes de la révision · soumettre une rotation de mot de passe et lire l'erreur du plan.
**Durée :** 10–15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Wallos n'a pas de base de données SQL ; database_type est fixé à NONE par Wallos_Common. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Wallos n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie la rotation automatisée des mots de passe de base de données. Non applicable — Wallos n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de mot de passe de base de données avant de redémarrer Cloud Run. Non applicable — Wallos n'a pas de base de données SQL. (par ex. 90) |

Rien dans ce groupe n'est actif pour Wallos. Le moteur est fixé à `NONE` par la configuration partagée, ce que lit le socle ; `database_type` sur le formulaire alimente uniquement les contrôles temporels de plan du socle, et le wrapper définit également en dur `enable_cloudsql_volume = false`.
La base de données de Wallos est le fichier SQLite sur NFS (Lab 11), qu'aucun paramètre ici ne touche.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation = true   # will be refused at plan
```

#### Étape 2 — Apply {#step-2--apply-10}

**Mise à jour**. Le plan échoue avec `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0].get('env', []) if e['name'].startswith('DB_')}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
```

Attendu : aucun volume Cloud SQL parmi les volumes (uniquement ceux de NFS et GCS), toutes les valeurs `DB_*` vides ou absentes, et aucun secret de mot de passe de base de données. Le chemin `database_type = "NONE"` et ses protections sont vérifiés sur App_CloudRun.

#### Points de vigilance {#watch-out-for-10}

- `database_password_length` et les paramètres de rotation n'ont aucun effet ici ; les modifier ne présente ni avantage ni inconvénient.
- Ne définissez pas `database_type` sur un moteur pour « ajouter une base de données » : Wallos ne dispose d'aucun chemin de code pour cela, vous paieriez donc pour une base de données inutilisée.

#### Rétablir {#revert-10}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents autour de Wallos, dont un qui
> accède au répertoire de la base de données sur NFS.

**Vous allez :** ajouter un job d'initialisation · ajouter un job nocturne qui monte le partage NFS
et indique la taille de la base de données Wallos · exécuter le job planifié à la demande.
**Temps :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés lors du déploiement. Wallos ne nécessite aucun job d'initialisation par défaut ; fournissez uniquement des jobs pour des tâches personnalisées de chargement de données ou de migration. |
| `cron_jobs` | `[]` | Oui | Tâches planifiées récurrentes déployées en tant que jobs Cloud Run (par exemple, pour des instantanés de collecte ou des tâches de maintenance). |

Wallos ne fournit **aucun** job d'initialisation, donc — contrairement aux modules dotés d'un job `db-init` — vous ne perdez
rien en fournissant votre propre liste. Un job doté de `mount_nfs = true` monte le même répertoire NFS par déploiement
sur `nfs_mount_path`, qui est ici `/var/www/html/db` (`App_CloudRun/jobs.tf`).

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [{
  name = "lab-marker", description = "Print the Wallos database directory"
  image = "alpine:3.19", mount_nfs = true, execute_on_apply = true
  command = ["/bin/sh", "-c"]
  args = ["echo 'lab init job ran' && ls -l /var/www/html/db"]
  cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
cron_jobs = [{
  name = "wallos-db-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /var/www/html/db && ls -l /var/www/html/db"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Les deux jobs **lisent** uniquement le répertoire. N'y écrivez rien : il contient le fichier SQLite actif.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-wallos-db-size` ainsi que le déclencheur du planificateur (scheduler), et exécute le
job d'initialisation. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
gcloud run jobs executions list --job="$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + the listing

gcloud scheduler jobs describe "$SERVICE-wallos-db-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-wallos-db-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-wallos-db-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # size and listing of /var/www/html/db
```

Attendu : le job d'initialisation a réussi, le planificateur est `ENABLED` avec votre cron, et les deux journaux listent
le fichier SQLite de Wallos. Les mécanismes des jobs et du planificateur sont vérifiés sur
Odoo_CloudRun ; ce que la liste affiche sur Wallos n'a pas
été enregistré.

#### Pour aller plus loin {#explore-further-9}

- Définissez `paused = true` sur l'entrée cron et réappliquez (nouvel apply) : le job du planificateur devient `PAUSED`.
- Ajoutez `mount_gcs_volumes = ["uploads"]` à un job pour voir le bucket de logos monté à côté du partage.

#### Points de vigilance {#watch-out-for-11}

- Ces `cron_jobs` sont des conteneurs séparés ; ils n'exécutent **pas** les propres tâches planifiées de Wallos.
  Celles-ci s'exécutent dans le démon cron à l'intérieur de l'instance de service active en permanence (Lab 4).
- Les jobs d'initialisation contournent le point d'entrée (entrypoint) de l'image ; ce sont de simples conteneurs exécutant votre commande.
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes qu'utilise Wallos, configurer un test de disponibilité (uptime check) qui vous alerte sur un chemin
> renvoyant réellement 200, et ajouter votre propre alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en cours d'exécution · créer un test de disponibilité sur `/` · ajouter une
alerte sur le volume de requêtes.
**Temps :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** aucun pour le test de disponibilité
(la base de référence maintient déjà une instance chaude), et `support_users` (Lab 2) si vous souhaitez
des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. Wallos n'a pas de point de terminaison /health dédié (confirmé en direct : nginx renvoie 404) — sonde la page de connexion racine à la place. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Wallos n'a pas de point de terminaison /health dédié (confirmé en direct : nginx renvoie 404) — sonde la page de connexion racine à la place, qui renvoie 200 une fois le serveur à l'écoute. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Autre configuration de sonde de démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Autre configuration de sonde de vivacité. Utilise /health (le point de terminaison de vivacité dédié de Wallos). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring pour le service Wallos. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN`). |

Ce qui est actif : `startup_probe` et `liveness_probe`, tous deux HTTP sur `/` (port 80), car Wallos n'a
pas de point de terminaison de santé dédié. `health_check_config` et `startup_probe_config` sont transmis mais
le socle construit les sondes à partir des paramètres `startup_probe`/`liveness_probe` de la configuration partagée,
de sorte qu'ils ne changent rien ; le chemin `/health` dans leurs descriptions et valeurs par défaut est un chemin auquel nginx
répond par une erreur 404. `uptime_check_config` est actif, et **son chemin par défaut est également `/health`** — veillez donc
à définir explicitement le chemin lorsque vous l'activez.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "wallos-request-volume"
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

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` sur le chemin `/` ; un test de disponibilité sur `/` ciblant
l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle
`$SERVICE-wallos-request-volume`. Vérifié sur
Odoo_CloudRun (les sondes, le test de disponibilité et les règles d'alerte
relèvent du code du socle) ; `/` renvoyant 200 sur Wallos provient de l'exécution du 2026-09-10.

#### Pour aller plus loin {#explore-further-10}

- Activez le test de disponibilité **sans** définir `path` et lisez où il pointe : `/health`, auquel
  nginx répond par 404, ce qui amènerait le test à signaler que Wallos est hors service alors qu'il est sain.
- Modifiez `startup_probe_config` et observez l'absence de changement sur la révision — confirmant ainsi quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Un code 200 sur `/` prouve que nginx et PHP répondent, et non que la page a été rendue : un déploiement
  précédent de Wallos a renvoyé 200 avec une erreur fatale PHP dans le corps de la réponse. Lisez le corps (Tâche 2) lors
  du diagnostic.
- Ne pointez pas un test de disponibilité vers `/healthz` : l'interface front-end de Cloud Run répond elle-même à ce chemin.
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

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Temps :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. Les journaux d'audit ne nécessitent rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont journalisées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud Audit Logs détaillés pour tous les services GCP pris en charge. |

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

**Update** (~3 à 5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module rapporte ce qui s'est réellement produit, pas ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, pas à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-11}

- Lisez un secret (Wallos n'en a aucun qui lui soit propre ; utilisez-en un que vous créez, comme dans le lab 6) avec `gcloud secrets versions access latest --secret=<name> --project="$PROJECT"`, et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de sa première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP est absente des niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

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

2. **Mettez à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Il n'y a pas de job de base de données à relancer.** La sauvegarde est le job `$SERVICE-files-export` (lab 7). Les données de Wallos résident dans le fichier SQLite sur NFS (lab 11) ainsi que dans le bucket des logos (lab 7) ; un job qui monte le partage peut accéder au fichier (lab 13).

6. **Attention aux quotas régionaux.** Par conception, ce service héberge une instance dotée d'un processeur alloué 24h/24 et 7j/7. Ne le réduisez pas à zéro pour économiser du quota, à moins d'accepter que les tâches planifiées de Wallos s'arrêtent pendant qu'il est arrêté (lab 4) ; n'utilisez jamais `gcloud run services update --scaling=0`, qui fixe définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Wallos n'a pas de job `db-init` propre ; remplacez-le par le nom d'un job que vous avez ajouté (lab 13).

   Filtres pour l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) ainsi que l'utilisation du processeur et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (lab 14 ; c'est le cas par défaut pour Wallos) ; vérifiez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (lab 23), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon la charge de travail déployée à l'intérieur du conteneur.

- **Révision malsaine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler des erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont été résolus. Un mauvais paramètre `container_port` ou une sonde de disponibilité (readiness) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (lab 5) — erreur 404 de l'application, erreur 404 de Google (absence de `run.invoker` ou chemin géré par le frontal comme `/healthz`), ou erreur 404 de l'entrée (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Code 200 mais l'application est cassée :** `/` peut répondre 200 avec une erreur PHP dans le corps de la page — lisez-la (tâche 2). `SQLite3::query(): Unable to execute statement: database is locked` signifie que le répertoire de la base de données se trouve sur GCS Fuse (`enable_gcs_db_volume = true`) ; remettez-le sur NFS (lab 11).
- **Comptes perdus, seul `admin` avec le mot de passe généré fonctionne :** la base de données n'est pas sur le partage que vous pensez — vérifiez le serveur et le chemin du volume NFS (lab 9) et assurez-vous que `enable_nfs` est toujours activé (lab 11).
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Le module ne fournit aucun job propre, à l'exception du job de sauvegarde `$SERVICE-files-export` (lab 7),
  par conséquent tout autre job listé est un job que vous avez ajouté (lab 13).
- **Les notifications de renouvellement se sont arrêtées :** l'instance a disparu ou est bridée — vérifiez que `minScale` est toujours `1` et que `cpu-throttling` est `false` (lab 4).
- **Le test de disponibilité (uptime check) échoue sur un service sain :** il sonde `/health` (valeur par défaut du module, qui renvoie une erreur 404) ou `/healthz` (répondu par le frontal) ; utilisez `/` (lab 14).
- **Données manquantes après un redémarrage :** prouvez où l'application écrit grâce à une séquence écriture-redémarrage-lecture (lab 11) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour devenir effectives après l'apply (lab 10).
- **Le plan échoue sur l'IAP, le périmètre, SQL personnalisé ou la rotation des mots de passe :** lisez le message — ces gardes-fous se déclenchent avant toute modification (labs 2, 5, 9, 12).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build défaillant sous Cloud Build → History.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Lorsqu'un périmètre est activé, toute identité extérieure à `fence_administrators` est bloquée par conception.
- **`Quota exceeded` / erreur 503 sans journaux lors d'un démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services actifs en permanence ; réduisez la taille des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cette action supprime tout ce que le module a créé — le service Cloud Run, les buckets GCS (y compris `gcs-$SERVICE-uploads` avec vos logos), tous les jobs Cloud Run que vous avez ajoutés, ainsi que les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le serveur NFS partagé, le registre) sont gérées séparément et ne sont pas supprimées ici ; le fait que le répertoire de ce déploiement sur le serveur NFS — **votre base de données Wallos** — soit supprimé avec lui n'est pas consigné, veillez donc à copier la base de données au préalable si vous souhaitez la conserver.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne possède pas ; supprimez-les vous-même :

| Laissé par | Élément | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Le bucket de sauvegarde daté que vous avez créé | `gcloud storage rm -r "gs://$SERVICE-backup-<stamp>"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 23 | Politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes, puis relancez **Delete**.

---

### Notes propres à Wallos pour les tâches 3 à 6 {#wallos-specific-notes-for-tasks-36}

- **Mise à niveau de Wallos.** Définissez `application_version` sur un tag `bellamy/wallos` exact (Lab 3). La nouvelle image fait l'objet d'une mise en miroir et la nouvelle révision réutilise la base de données sur NFS ; copiez d'abord la base de données, car une version plus récente pourrait la migrer.
- **Un secret, pas de Cloud SQL.** Secret Manager détient uniquement le premier mot de passe administrateur, et il n'y a pas de base de données dans Cloud SQL ; les comptes et les abonnements se trouvent dans le fichier SQLite sur le partage NFS.
- **Le mot de passe généré ne permet pas de se connecter :** il s'agit du *premier* mot de passe. Le déploiement ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans Wallos.
- **Conservez les deux paramètres épinglés.** `min_instance_count = 1` maintient l'exécution des tâches planifiées et `max_instance_count = 1` garantit un écrivain unique sur la base de données (Lab 4).
- **Le bucket `db` est vide par conception.** Il est créé mais non monté (`enable_gcs_db_volume =
  false`) ; son inoccupation ne signifie pas qu'il manque des données.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | Décrit l'objectif du module. (ex. : « Wallos Cloud Run : Déploie l'outil de suivi des abonnements et des dépenses récurrentes Wallos sur Google Cloud Run. ») |
| `module_documentation` | voir `variables.tf` | **No** | URL pointant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. (ex. : ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **No** | Catalogue explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation du déploiement) pour déterminer quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés correspondent de manière biunivoque aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est celle que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **No** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | voir `75` | **No** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. (ex. : 50) |
| `require_credit_purchases` | voir `false` | **No** | Applique une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | voir `true` | **No** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **No** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | voir `true` | **No** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque cette option est vraie, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-la sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | voir `[]` | **No** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **No** | Liste des utilisateurs chargés de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Yes | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | voir `""` | Yes | E-mail du compte de service à emprunter (impersonation) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | voir `false` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy. Wallos n'utilise pas Cloud SQL — cette valeur doit rester fausse. |
| `backup_uri` | voir `""` | **No** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le bucket de sauvegardes. La modification de ce paramètre ne change rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Yes | Mode d'application de Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_revisions_to_retain` | voir `7` | Yes | Nombre maximal de révisions Cloud Run à conserver. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | voir `""` | Yes | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | voir `""` | Yes | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | voir `""` | Yes | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | voir `""` | Yes | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | voir `""` | Yes | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | voir `[]` | Yes | Conteneurs SIDECAR au sein du pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP / de bouclage (loopback) que la communication de service à service de Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | voir `[]` | Yes | Services Cloud Run distincts nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est strictement interne (internal-only). |
| `application_database_name` | voir `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (tirets → traits de soulignement). |
| `application_database_user` | voir `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Yes | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_image` | voir `""` | Yes | URI d'image pour `prebuilt` (requis dans ce cas — vérification au moment du plan), ou source de mise en miroir. |
| `container_resources` | voir `variables.tf` | Yes | Limites de processeur / mémoire (optionnel `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | voir `""` | Yes | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | voir `false` | Yes | Idem que ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | voir `false` | Yes | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `enable_redis` | voir `false` | Yes | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans authentification) `REDIS_URL`. En l'absence de `redis_host`, l'hôte est la VM NFS (qui exécute Redis). |
| `job_execution_wait_timeout` | voir `900` | Yes | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'interrompre l'opération. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai global du build. Définissez cette valeur au moins sur le produit du délai d'expiration de la tâche du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | voir `{}` | Yes | ID de secret Secret Manager pour lesquels le SA de charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | voir `[]` | Yes | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant de les activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'elle est appelée à partir d'un module wrapper, et non directement de cette variable. La modification de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | voir `""` | Yes | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | voir `"nfs-data-volume"` | Yes | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | voir `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche de texte par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'elle est appelée à partir d'un module wrapper, et non directement de cette variable. La modification de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | voir `""` | **No** | CIDR du sous-réseau principal du VPC **intégré** (en mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | voir `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification activée (AUTH enabled), définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à cet état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | voir `""` | Yes | Hôte Redis explicite (par exemple, une IP Memorystore). Memorystore n'est jamais découvert automatiquement. |
| `redis_port` | voir `"6379"` | Yes | Injecté en tant que `REDIS_PORT`. |
| `sql_instance_base_name` | voir `"app-sql"` | Yes | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | voir `""` | **No** | Cible une instance spécifique au lieu d'effectuer une découverte. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Wallos sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, épingler `application_version` et tracer l'image et la révision nouvellement mises en miroir |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le processeur et la mémoire, et comprendre pourquoi Wallos s'exécute exactement avec une seule instance toujours active et un processeur toujours alloué |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant Wallos |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer le déplacement automatique d'une variable nommée d'après des identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Découvrir le rôle du groupe de sauvegarde pour une application sans base de données SQL, voir l'effet d'une importation de sauvegarde sur un site en cours d'exécution, et copier le bucket de logos |
| Lab 8 — CI/CD et intégration GitHub | Activer l'autorisation binaire et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Voir le plan refuser le SQL personnalisé et découvrir quel serveur NFS héberge la base de données Wallos |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Wallos, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Lire les points de montage NFS et GCS Fuse, ajouter un bucket et prouver que la base de données Wallos survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Confirmer depuis le service en cours d'exécution que Wallos n'a pas de base de données Cloud SQL, et voir le plan refuser la rotation des mots de passe |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation ainsi qu'un job planifié qui rapporte la taille de la base de données Wallos sur NFS |
| Lab 14 — Observabilité et santé | Lire les sondes de Wallos, créer un test de disponibilité sur un chemin qui renvoie 200, et ajouter une politique d'alerte personnalisée |
| Lab 23 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé |
