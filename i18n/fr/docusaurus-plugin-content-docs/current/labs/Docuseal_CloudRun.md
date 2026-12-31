---
title: "Docuseal sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Docuseal sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Docuseal_CloudRun.md @ ce7fdd13 sha256:c76a7fc2663e -->

# Docuseal sur Cloud Run — Guide de lab {#docuseal-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Docuseal_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, dont la majeure partie à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 7 à 8 heures.

DocuSeal est une plateforme de signature de documents open source (une alternative à DocuSign) : vous y téléchargez un
PDF, y placez des champs et l'envoyez pour signature. Le module **DocuSeal on Cloud Run** l'exécute en tant
que service Cloud Run v2 (gen2) sur le port 3000, adossé à Cloud SQL pour PostgreSQL 15. C'est un wrapper léger :
les éléments spécifiques à DocuSeal proviennent de la configuration de l'application DocuSeal partagée — une
image légère construite `FROM docuseal/docuseal` dont le point d'entrée assemble `DATABASE_URL` à partir des
variables `DB_*` de la plateforme, puis démarre le serveur web Puma de DocuSeal, un secret Rails
`SECRET_KEY_BASE` généré, un seau `storage`, un job `db-init` et un job `docuseal-prepare` qui
crée le premier administrateur avec un mot de passe généré. DocuSeal conserve ses fichiers sous
`WORKDIR` (`/data/docuseal`), qui est l'emplacement où ce module monte le partage NFS. Tout le reste —
réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun.

Deux valeurs par défaut diffèrent de la plupart des modules Cloud Run, et toutes deux sont délibérées. Le service se connecte à Cloud SQL via l'**IP privée
avec SSL** plutôt que via la socket (`enable_cloudsql_volume = false`), car l'analyseur d'URL de Rails
ne peut pas lire le chemin de la socket. De plus, il est **toujours actif (always-on)** : `min_instance_count = 1` avec
`cpu_always_allocated = true`, car DocuSeal envoie ses e-mails et webhooks depuis une file d'attente
(Sidekiq) située à l'intérieur du conteneur. Avec 2 vCPU / 4 GiB, cela facture une instance 24h/24 (Lab 4).

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non DocuSeal
en soi. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les
labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 et 2).** Déployer une base de référence avec les paramètres par défaut et la vérifier (y compris la première connexion en tant qu'administrateur).
  Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer DocuSeal avec les valeurs par défaut, se connecter en tant qu'administrateur et répertorier chaque ressource créée | 30–40 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter DocuSeal sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Barrière uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, décider si DocuSeal doit rester toujours actif, et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer l'authentification Google devant DocuSeal | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et gérées par Secret Manager, et voir les valeurs nommées comme des secrets migrées automatiquement vers Secret Manager | 20 min | Négligeable | Aucun |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer DocuSeal derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter des buckets et un montage GCS Fuse, et prouver qu'un document téléversé survit à une nouvelle révision | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Voir quels paramètres de base de données sont actifs et exécuter une rotation automatique du mot de passe de bout en bout | 30 à 40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Enchaîner votre propre job après le job `db-init`, et ajouter un job nocturne qui indique la taille du stockage des documents | 25 min | Faible | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune DocuSeal's probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte, et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez DocuSeal depuis la plateforme RAD, connectez-vous en tant qu'administrateur et localisez chaque ressource qu'il provisionne.
- Expliquez comment le module connecte DocuSeal à PostgreSQL et où il conserve les documents.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes
  de service partagés dont dépend ce module). Vous n'avez pas besoin de le
  déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et, sinon, le provisionne avant ce module (voir
  la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Un accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Docuseal (Cloud Run)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme build l'image DocuSeal dans Cloud Build, crée le mot de passe de la base de données, le secret `SECRET_KEY_BASE` et le mot de passe de l'administrateur, exécute le job `db-init` (il crée ou met à jour le rôle et la base de données, et réessaie jusqu'à trois fois) puis le job `docuseal-prepare` (il crée les tables et le premier administrateur), et démarre le service. Les premiers apply prennent environ **20–35 minutes** (Cloud SQL et le build de l'image monopolisent l'essentiel du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~docuseal" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La configuration de base avec les valeurs par défaut : 2 vCPU / 4 Go, CPU toujours alloué, une instance maintenue au chaud et jusqu'à cinq, sondes de démarrage et de vivacité HTTP sur `/up`, pas de socket Cloud SQL (TCP en IP privée avec SSL), le partage NFS sur `/data/docuseal`, Redis désactivé, et deux buckets — `gcs-$SERVICE-storage` provenant de la configuration de DocuSeal (prévention de l'accès public activée) et `gcs-$SERVICE-data` provenant de la liste `storage_buckets` par défaut — en plus du bucket de sauvegardes du socle.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que DocuSeal est opérationnel :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/up"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 302 (to sign-in)
   ```

   Voici les résultats indiqués par l'enregistrement du 2026-09-11 pour le service Cloud Run. Un code 302 sur `/` est normal : DocuSeal redirige chaque visiteur non authentifié. Une erreur 404 de style Google sur chaque chemin signifierait en revanche que l'autorisation d'appel public est manquante (tâche 5).

2. Voyez comment le point d'entrée s'est connecté :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep "cloud-entrypoint"
   ```

   Attendez-vous à `DATABASE_URL: private-IP TCP with sslmode=require (<ip>:5432)`, puis à `WORKDIR=/data/docuseal SECRET_KEY_BASE=<set>` et au transfert vers Puma.

3. **Connectez-vous en tant qu'administrateur.** Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec `admin@example.com` (le paramètre `admin_email`) et le mot de passe généré, qui se trouve dans le secret nommé par la sortie `admin_password_secret` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~docuseal-admin-password" --format="value(name)" | head -1)"
   ```

   Le job `docuseal-prepare` crée cet administrateur avant que le site ne soit public, de sorte que le formulaire de configuration de DocuSeal ne s'ouvre pas. Modifiez le nom, l'adresse e-mail et le mot de passe dans votre profil. Un site qui comportait déjà des utilisateurs lors de sa mise à jour les conserve, ainsi que leurs mots de passe.

4. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~docuseal" --format="value(name)"
   # the DB password plus secret-<tenant-prefix>-docuseal-secret-key-base
   # and secret-<tenant-prefix>-docuseal-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Considérez `SECRET_KEY_BASE` comme permanent** : Rails signe les sessions et chiffre les identifiants stockés avec cette valeur, de sorte qu'une nouvelle valeur déconnecte tout le monde et peut rendre les paramètres chiffrés illisibles.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter DocuSeal sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs autorisés à accéder via IAM et à recevoir les alertes de surveillance (par exemple, ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module (par exemple, &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "esign" } # lowercase keys/values
dedicated_service_account_id = "docuseal-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: docuseal-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~docuseal-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# DocuSeal still works under the new identity (secrets, database and NFS reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/up"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte tous les jobs ainsi que le service ; effectuez cette opération pendant une période creuse. Effacer cette valeur ramène DocuSeal dans le compte partagé.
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


---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre une montée de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"docuseal"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run et les secrets de Secret Manager (par exemple, 'docuseal'). |
| `display_name` | `"DocuSeal"` | Yes | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme (par exemple, 'DocuSeal'). |
| `description` | see `variables.tf` | Yes | Brève description de l'objectif de l'application (par exemple, 'DocuSeal document signing on Cloud Run'). |
| `application_version` | `"latest"` | Yes | Version de DocuSeal à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '3.4.4', ce qui évite qu'un site ne change de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. |
| `admin_email` | `"admin@example.com"` | Yes | Adresse e-mail de connexion du premier administrateur. Le mot de passe est généré et conservé dans Secret Manager (sortie `admin_password_secret`). Utilisé uniquement sur un nouveau site. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "DocuSeal (lab)"                     # free text, safe to change any time
description         = "DocuSeal module lab walkthrough"
application_version = "<docuseal-release>"                 # an exact tag published for docuseal/docuseal; was latest (3.4.4)
```

**Ce qu'elles font dans ce module.** `application_version` est transmis au build de l'image en tant qu'argument `DOCUSEAL_VERSION`, il sélectionne donc la version de DocuSeal et balise également l'image dans Artifact Registry ; choisissez un tag qui existe sur Docker Hub. `description` devient la description du service Cloud Run. `display_name` nomme le tableau de bord Cloud Monitoring (`<display_name> - Cloud Run Dashboard (…)`), qui n'existe qu'une fois la surveillance configurée (destinataires d'alertes, règles d'alerte ou test de disponibilité — labs 2 et 14).

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version exécute Cloud Build (~3–5 min) et crée un nouveau réplica ; les champs de nom mettent à jour le service sur place. Rien n'est détruit. **Ne revenez pas à une version plus ancienne** que celle qui s'exécute déjà : les migrations de schéma de DocuSeal s'effectuent uniquement vers l'avant.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/docuseal:<docuseal-release> (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect <docuseal-release>

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Reconnectez-vous : vos modèles et soumissions sont toujours là, car ils résident dans Cloud SQL et sur le partage NFS, et non dans le réplica.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et effectuez un nouvel apply : le build utilise la version testée `3.4.4`, et l'image dans Artifact Registry est balisée `3.4.4`, de sorte que le tag indique ce qui s'exécute. Le **digest** de l'image du réplica le confirme (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche pas d'avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; un changement crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant les anciens orphelins ou en les détruisant.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `display_name = "DocuSeal"` et la description par défaut. Laissez `application_version` sur la version que vous avez choisie ; revenir à `latest` n'est sûr que si la version sous-jacente à `latest` (`3.4.4`) n'est pas plus ancienne que celle-ci.

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement DocuSeal, décider s'il doit rester actif en permanence et déployer
> en toute sécurité avec la répartition du trafic.

**Vous allez :** modifier le processeur et la mémoire · passer à un processeur basé sur les requêtes et passer à zéro · plafonner le
nombre d'instances · baliser et répartir le trafic entre les réplicas · voir quels champs d'exécution sont actifs.
**Durée :** 30–40 min · **Coût :** les **valeurs par défaut** facturent déjà une instance 2 vCPU / 4 GiB active en permanence
24h/24 ; les paramètres de ce lab réduisent ce coût · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante, ou 'custom' pour compiler une image modifiée à partir du code source à l'aide de Cloud Build. |
| `container_image` | `""` | Yes | URI complet de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Docuseal par défaut. |
| `cpu_limit` | `"2000m"` | Yes | Limite de processeur allouée à chaque instance de conteneur. (par ex., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Docuseal nécessite au moins 2Gi pour un fonctionnement fiable. (par ex., '4Gi') |
| `cpu_always_allocated` | `true` | Yes | Lorsque cette valeur est à true (la valeur par défaut ici), le conteneur conserve son processeur entre les requêtes (facturation basée sur les instances). DocuSeal envoie ses e-mails et webhooks à partir d'une file d'attente (Sidekiq) à l'intérieur du conteneur, qui a besoin de processeur une fois la requête terminée. Définissez sur false uniquement si les e-mails et webhooks tardifs sont acceptables. |
| `container_resources` | `null` | Yes | Limites de ressources processeur et mémoire allouées à chaque instance de conteneur. cpu_limit est spécifié en millicores (par ex., '2000m'). memory_limit est spécifié en Mo ou Go (par ex., '4Gi'). Lorsqu'il est défini, remplace cpu_limit et memory_limit. |
| `min_instance_count` | `1` | Yes | Nombre minimal d'instances de conteneur Cloud Run à maintenir en cours d'exécution. Par défaut 1 : DocuSeal envoie ses e-mails et webhooks à partir d'une file d'attente à l'intérieur du conteneur, une instance doit donc être en cours d'exécution. Avec 0, cela ne coûte rien en cas d'inactivité, les documents importés sont en sécurité sur le disque partagé, mais les e-mails peuvent attendre la prochaine visite. |
| `max_instance_count` | `5` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coût. Doit être >= min_instance_count. (par ex., 5) |
| `container_port` | `3000` | Yes | Port TCP sur lequel Docuseal écoute à l'intérieur du conteneur. La valeur par défaut est 3000 (railsserver). |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez « gen2 » (recommandé). |
| `timeout_seconds` | `300` | Yes | Durée maximale d'une requête en secondes avant que Cloud Run ne renvoie une erreur 504. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un proxy sidecar Unix-socket Cloud SQL Auth Proxy. DocuSeal est une application Rails dont l'analyseur d'URI ne parvient pas à analyser le DSN de socket ; elle se connecte donc via TCP en IP privée (sslmode=require) à la place — conservez cette valeur à false. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Cloud Run. |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Toujours à true pour Docuseal (image Docker Hub). |
| `traffic_split` | `[]` | Yes | Allocation du trafic entre les réplicas Cloud Run pour les déploiements canaris. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. (par ex., 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "1000m"   # 1 vCPU
memory_limit         = "2Gi"     # the floor the module's own guidance gives for DocuSeal
cpu_always_allocated = false     # CPU only while serving requests; mails and webhooks can be late
min_instance_count   = 0         # scale to zero when idle
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600       # large PDF uploads
service_labels       = { tier = "esign" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 1000m` (ou `'1'`), `memory: 2Gi`, pas de `minScale` (ou `'0'`), `maxScale: '2'`,
`cpu-throttling: 'true'` (basé sur les requêtes), `timeoutSeconds: 600`, ainsi que votre label et votre annotation.
Patientez ensuite 20 minutes sans trafic et chronométrez une requête — elle subit désormais un démarrage à froid (un démarrage de Rails),
ce qui fait partie du prix à payer pour ne pas facturer une instance inactive. L'autre contrepartie : les e-mails et les webhooks peuvent
attendre la prochaine visite.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/up"
```

#### Pour aller plus loin {#explore-further-2}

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
- **Is always-on needed?** Oui, si les e-mails et les webhooks doivent partir à l'heure. DocuSeal les envoie depuis
  une file d'attente (Sidekiq) à l'intérieur du conteneur, ce qui nécessite du processeur après la fin de la requête. C'est pourquoi
  les valeurs par défaut sont `min_instance_count = 1` et `cpu_always_allocated = true`. N'utilisez les paramètres
  plus économiques de ce lab que si des e-mails et des webhooks tardifs sont acceptables. Le délai n'a pas été mesuré.
- `container_resources`, lorsqu'il est défini, **remplace** `cpu_limit` et `memory_limit` : le wrapper
  l'applique par-dessus le dimensionnement propre à la configuration de DocuSeal. Laissez-le à `null` et utilisez les deux champs simples.
- `container_image_source = "prebuilt"` avec `container_image` défini ignore le build léger et exécute
  l'image que vous nommez. Le point d'entrée qui assemble `DATABASE_URL` n'existe que dans le build personnalisé, donc une
  image `docuseal/docuseal` standard démarrerait sans URL de base de données.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` en dessous de 2Gi est inférieur aux recommandations du module pour DocuSeal.
- `container_port` doit rester à 3000 — le serveur Puma de DocuSeal y écoute.
- `enable_cloudsql_volume` doit rester `false` : l'analyseur d'URL de Rails ne peut pas lire le chemin du socket,
  et avec le socket monté, le point d'entrée bascule vers la forme de socket de `DATABASE_URL`.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible ; revenir à 0 supprime le test de disponibilité.
- Plusieurs instances ne posent pas de problème : DocuSeal conserve son état dans PostgreSQL et ses fichiers sur le partage
  NFS partagé, et la recommandation du module est de désactiver Redis.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 5
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière crée une révision de plus et revient à la valeur par défaut d'activité permanente.

---


---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de DocuSeal et exiger une connexion
> Google avant que quiconque ne voie DocuSeal.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic peuvent accéder au service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Contrôle quel trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy pour exiger une authentification par identité Google. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs autorisés à accéder via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder via l'IAP. (ex. : ['group:support@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/up" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/up` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/up"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de DocuSeal.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoquant et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est intentionnel : l'activation d'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait DocuSeal accessible à
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de DocuSeal (par exemple SMTP) via
  Cloud NAT. Vérifiez que le service renvoie toujours 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ;
  page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; erreur 404 propre à DocuSeal =
  mauvais chemin.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une connexion Google en amont de DocuSeal ; la propre connexion de DocuSeal (le cas échéant) s'applique toujours en aval.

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


---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre des configurations et des identifiants à DocuSeal en toute sécurité, et voir le module
> empêcher les valeurs ayant l'apparence d'identifiants d'apparaître en texte clair.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion automatique d'une variable au nom d'identifiant en secret.
**Temps :** 20 min · **Coût :** négligeable (un ou deux secrets) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run. À utiliser pour la configuration non sensible de Docuseal. (ex. : &#123; FORCE_SSL = "true" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes écrites directement dans Secret Manager lors du déploiement. À utiliser lorsque la valeur du secret est connue au moment du plan et doit être injectée sans référencer un secret existant. Toutes les valeurs sont traitées comme sensibles. (ex. : &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que vous allez référencer (épinglé à votre région, ce qui est requis pour les projets gérés par RAD) :

```bash
printf 'lab-secret-value' | gcloud secrets create docuseal-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"
  LAB_MARKER        = "group-6"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { LAB_SECRET = "docuseal-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Attendez-vous à la création d'un nouveau secret (pour `SMTP_PASSWORD`), à l'attribution de rôles IAM sur les secrets et à une nouvelle révision. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|LAB_MARKER|LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Attendu : `TZ` et `LAB_MARKER` ont des lignes `value:` en clair ; `LAB_SECRET` et
`SMTP_PASSWORD` ont des blocs `secretKeyRef` (pas de texte en clair) ; un secret nommé
`secret-$SERVICE-env-smtp-password-...` existe.

#### Pour aller plus loin {#explore-further-4}

- Définissez `protect_sensitive_environment_variables = false` et relancez apply : `SMTP_PASSWORD` s'affiche
  désormais en texte clair pour toute personne ayant un accès en lecture au service — c'est la raison pour laquelle la valeur par défaut est `true`.
- Référencez un secret qui n'existe pas : le plan affiche un avertissement le mentionnant (il n'échoue pas),
  et la révision échoue ensuite à démarrer car le secret ne peut pas être résolu.
- **`explicit_secret_values` ne crée pas de secrets.** Sa description indique qu'il écrit des valeurs
  dans Secret Manager, mais le module socle n'utilise que ses **clés**, afin d'éviter une vérification d'existence au moment du plan pour les secrets que le module crée lui-même. Une valeur que vous y saisissez n'est stockée nulle part et n'atteint aucun conteneur. Utilisez `secret_environment_variables` avec un secret que vous avez créé, comme ci-dessus.

#### Points de vigilance {#watch-out-for-4}

- Les secrets sont lus au démarrage d'une instance. L'ajout d'une nouvelle version d'un secret référencé n'est pris en compte par
  DocuSeal qu'à la révision suivante ou lors du redémarrage de l'instance.
- Dans un projet géré par RAD, les secrets doivent être épinglés à la région de déploiement ; un secret avec réplication automatique (globale) est refusé par la politique d'emplacement.

#### Rétablir {#revert-4}

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Supprimez ensuite le secret que vous avez créé : `gcloud secrets delete docuseal-lab-marker --project="$PROJECT" --quiet`.

---


---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de la base de données, en lancer une à la demande et restaurer un dump dans la base de données.

**Vous allez :** modifier le planning de sauvegarde et la rétention · exécuter une sauvegarde à la demande et retrouver le fichier · apprendre quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage de bucket) · **Prérequis / configuration externe :** aucun. Une restauration nécessite un dump personnel placé dans `gs://gcs-$SERVICE-backups/backup.sql` ; DocuSeal ne fournit pas d'exemple de dump.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour la sauvegarde automatisée de la base de données. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | **Non** | Source pour l'import de la sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à importer. Pour une source GCS, indiquez le nom du fichier dans le bucket de sauvegardes (ex. : 'backup.sql'). Pour une source Google Drive, indiquez l'ID du fichier. Utilisé uniquement lorsque enable_backup_import est défini sur true. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'gz') |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

**Restauration (lue depuis le code, non exécutée sur ce module).** Une sauvegarde va uniquement dans une base de données **vide** ; sur un site qui contient des données, l'import s'arrête et ne modifie rien. Effectuez donc un deuxième déploiement avec un autre `application_name` et un autre `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min). Une mise à jour de restauration ultérieure exécute le job d'import ; l'apply échoue de manière visible si l'import se termine par un code de retour différent de zéro.

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une unique règle de cycle de vie qui supprime uniquement `unfinished-backups/` après 2 jours
(les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/`
plus anciennes que cette durée et conserve les trois plus récentes) ainsi qu'à un nouveau fichier dump dans le bucket de sauvegardes. Le dump
contient les tables de DocuSeal ; les PDF importés se trouvent sur le partage NFS et n'y figurent pas.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Restaurer l'un de vos propres exports : copiez-le vers `gs://gcs-$SERVICE-backups/backup.sql` (ou définissez `backup_file` avec son nom) et activez l'import.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- L'import lit le fichier nommé dans `backup_file` et rien d'autre ; un fichier manquant provoque l'échec du job d'import, et du apply avec lui.
- Un import qui échoue avec `password authentication failed` signifie généralement que le mot de passe de la base de données et le secret ont divergé (voir le Lab 12, `database_password_length`) ; réexécutez `$SERVICE-db-create`.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

Si vous avez exécuté une restauration, définissez `enable_backup_import = false` dans le même retour arrière (rollback).

---


---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour le déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer la CI/CD des déploiements directs Cloud Build vers un pipeline Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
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

- **Barrières de sécurité.** Soumettre `enable_cloud_deploy = true` sans `enable_cicd_trigger` : cela échoue lors du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : avec le déclencheur opérationnel, configurez `enable_cloud_deploy = true`. Dans ce module, le déclencheur met alors directement à jour le service de la première étape et ne crée pas lui-même de release Cloud Deploy. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des étapes `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` nécessite une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière (rollbacks) compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false` et `enable_cloud_deploy = false` si vous les avez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab utilise le propre bucket `gcs-$SERVICE-data` du module.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue bruyamment :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-data/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-data"     # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2 à 3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez les fichiers préparés : `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. La table `lab_order` reste dans la base de données.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer DocuSeal derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application web,
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et redirige le trafic entrant) · atteindre
DocuSeal sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une politique Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS sous votre contrôle.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor frontal d'un équilibreur de charge HTTPS global. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR IP autorisées pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. (ex. : 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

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

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# DocuSeal through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/up"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/up?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/up?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/up"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `sign.<your-domain>` pointant vers `LB_IP`, puis configurez
  `application_domains = ["sign.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/up" | grep -i location`.
- Vérifiez le comportement du CDN sur des requêtes répétées pour l'un des assets statiques de DocuSeal (récupérez un chemin depuis
  le code source de la page) avec `curl -sI "https://$LB_HOST/<asset-path>" | grep -i -E "age|cache"`.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- DocuSeal génère les liens de ses e-mails à partir de l'hôte de la requête. Une fois que Cloud Armor ferme l'URL `run.app`, connectez-vous et envoyez des documents via le nom d'hôte de l'équilibreur de charge, afin que les liens reçus par les destinataires pointent vers une adresse qui répond. Cela découle du chemin du code et n'a pas été testé.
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


---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter des buckets et un montage GCS Fuse, et prouver que les documents de DocuSeal sont durables.

**Vous allez :** ajouter un bucket et un montage GCS Fuse · effectuer un test d'écriture-redémarrage-lecture sur un document importé.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des pièces jointes Docuseal. |
| `nfs_mount_path` | `"/data/docuseal"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté pour les documents et pièces jointes importés dans DocuSeal. Doit être égal au WORKDIR de DocuSeal (/data/docuseal). |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |

**Où DocuSeal conserve ses données.** Les enregistrements se trouvent dans PostgreSQL. Les documents importés et signés sont stockés sur le disque sous `WORKDIR`, que la configuration de DocuSeal définit sur `/data/docuseal` — le montage NFS. Le bucket `gcs-$SERVICE-storage` créé par la configuration n'est **pas** utilisé par DocuSeal : rien ne le monte et aucun backend de stockage cloud n'est configuré. Il est utilisé ci-dessous comme point de montage. `nfs_instance_name` (également présent dans ce groupe) choisit le serveur NFS ; laissez-le vide sur un socle `Services_GCP`.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "storage" },                                # restate the DocuSeal configuration's bucket
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "storage"
  { name = "storage", bucket_name = "", mount_path = "/mnt/gcs-storage", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Génère une nouvelle révision avec le volume supplémentaire ; aucun bucket n'est créé ou détruit. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-storage and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-storage at /mnt/gcs-storage and the NFS volume at /data/docuseal (no /cloudsql)
```

**Écriture-redémarrage-lecture sur un document.** Dans DocuSeal, importez un petit PDF en tant que nouveau modèle et enregistrez-le. Forcez ensuite une nouvelle révision et lisez-le :

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Rouvrez le modèle : le PDF doit toujours s'afficher. Les documents résident dans `/data/docuseal` sur le partage NFS, et non dans le conteneur ; ils doivent donc survivre aux révisions et au passage à zéro réplica. Aucun import n'a été testé dans les exécutions de test réutilisées, c'est donc l'étape qui le prouve sur votre déploiement. (La **Mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- Copiez un fichier dans le bucket de stockage et confirmez qu'une nouvelle révision le voit sous `/mnt/gcs-storage` (DocuSeal lui-même ne le verra pas).
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Omettre `storage` de `storage_buckets` ne le supprime pas — la configuration de DocuSeal en a la charge.
- La suppression d'une entrée de `storage_buckets` (y compris la valeur par défaut `data`) supprime ce bucket ainsi que son contenu (`force_destroy` vaut true par défaut).
- Ne désactivez pas `enable_nfs` et ne déplacez pas `nfs_mount_path` hors de `/data/docuseal` : DocuSeal écrit ses fichiers dans `WORKDIR` quel que soit le montage indiqué, de sorte que sans le partage, chaque document importé et signé est perdu lors d'un redémarrage.

#### Rétablir {#revert-9}

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

Ceci supprime le montage supplémentaire ; le bucket `storage` est conservé.

---


---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** voir quels paramètres de base de données sont actifs et faire pivoter le mot de passe de la base de données automatiquement sans perturber l'application.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · lire la cible de connexion de DocuSeal · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. Docuseal requiert PostgreSQL. (par ex., 'POSTGRES_15') |
| `db_name` | `"docuseal"` | Oui | Nom de la base de données PostgreSQL pour Docuseal. (par ex., 'docuseal') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"docuseal"` | Oui | Nom d'utilisateur de l'utilisateur de la base de données PostgreSQL pour Docuseal. (par ex., 'docuseal') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré aléatoirement pour l'utilisateur de la base de données. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer le service Cloud Run. (par ex., 90) |

**Ce que chaque paramètre fait réellement dans ce module.**

- `db_name` et `db_user` ne nomment rien et ne figurent pas sur le formulaire : la base de données et l'utilisateur portent le nom du service (`$SERVICE`, les tirets étant remplacés par des underscores), et le socle injecte ces noms en tant que `DB_NAME` et `DB_USER`.
- Les alias `db_*_env_var_name` et `service_url_env_var_name` ne figurent pas sur ce formulaire, et DocuSeal n'en a pas besoin : le point d'entrée lit les noms standard `DB_*`.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour (Update).** Ajoute le job de rotation, le service de dispatch, le déclencheur Eventarc et un compte de service dédié au gestionnaire de rotation (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER"
```

Attendez-vous à ce que `DB_HOST` et `DB_IP` soient tous deux égaux à l'IP privée de l'instance (aucun socket n'est monté, car `enable_cloudsql_volume = false`), et à ce que `DB_NAME` et `DB_USER` soient égaux au nom du service, et non à `docuseal`.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/up"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version `ENABLED`, la précédente étant
`DISABLED` (conservée pour un retour en arrière). Les instances lisent le mot de passe au démarrage ; pour prouver qu'une *nouvelle*
instance utilise le nouveau mot de passe, forcez-en une (appliquez une **mise à jour** avec un changement sans conséquence, par exemple
`environment_variables = { ROTATION_CHECK = "1" }`), puis connectez-vous à DocuSeal et ouvrez un modèle
— cette action lit la base de données. `/up` ne suffit pas à prouver que la base de données est joignable.

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Listez les bases de données de l'instance et trouvez celle que `DB_NAME` nomme : `gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`.
- Soumettez `database_type = "MYSQL_8_0"` et lisez l'erreur du plan : le module rejette MySQL.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve l'ancien mot de passe. Pour corriger ce problème, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** Une vérification au moment du plan rejette MySQL, l'entrypoint construit une URL `postgresql://`, et `NONE` (que la vérification autorise) laisse DocuSeal sans base de données.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à une défaillance TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Configurez `enable_auto_password_rotation = false` et faites un apply. Le job de rotation, le répartiteur, le déclencheur et le compte de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---


---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents à côté de ceux que le module crée pour
> DocuSeal.

**Ce que vous allez faire :** enchaîner un job après le job `db-init` du module · ajouter un job nocturne qui
rapporte la taille du stockage des documents · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés pendant le déploiement pour initialiser Docuseal. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes pour la maintenance de Docuseal. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  { # your job, chained after the module's db-init
    name = "lab-marker", description = "Write a marker to the NFS share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u > /data/docuseal/lab-marker.txt && echo 'lab init job ran' && cat /data/docuseal/lab-marker.txt"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "storage-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /data/docuseal && ls /data/docuseal"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-storage-size` et le déclencheur du planificateur, et exécute la
chaîne d'initialisation dans l'ordre. Environ 5 minutes. Un job avec `mount_nfs = true` monte le partage au
niveau du `nfs_mount_path`, `/data/docuseal` du module — le `WORKDIR` de DocuSeal.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-storage-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-storage-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-storage-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the document storage size
```

Attendu : chaque job d'initialisation a réussi dans l'ordre de la chaîne (`lab-marker` se termine après `db-init`), le
planificateur est `ENABLED` avec votre cron, et l'exécution manuelle journalise la taille du stockage des documents.

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Ajoutez `secret_env_vars` à un job pour lui transmettre un secret (nom de variable d'environnement vers nom de secret).

#### Points de vigilance {#watch-out-for-11}

- Vos jobs sont ajoutés à ceux du module, `db-init` et `docuseal-prepare`. Ne réutilisez pas ces
  noms : un job portant le même nom remplace celui du module.
- Un job doté de son propre `command` contourne l'entrypoint de DocuSeal, de sorte que sur l'image DocuSeal, il n'a pas de
  `DATABASE_URL` ; il ne voit que les variables `DB_*` de la plateforme.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés ; les propres jobs du module restent. Le fichier marqueur
reste dans le `WORKDIR` de DocuSeal ; il pèse quelques octets et DocuSeal l'ignore.

---


---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de DocuSeal à son temps de démarrage, configurer un test de disponibilité qui vous alerte par bip, et ajouter
> votre propre alerte de métrique.

**Ce que vous allez faire :** inspecter et ajuster les sondes actives · créer un test de disponibilité sur `/up` ·
ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Cloud Run. Docuseal a un démarrage lent en raison de la migration du schéma. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Cloud Run. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage au niveau du service Cloud Run. Détermine quand le conteneur est prêt à recevoir du trafic après son démarrage. Docuseal a un démarrage lent en raison de la migration du schéma au premier démarrage. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité au niveau du service Cloud Run. Vérifie périodiquement si le conteneur en cours d'exécution est sain. En cas d'échec pendant failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service, tous deux
en HTTP sur `/up` (démarrage après 60 s puis toutes les 15 s avec 30 échecs autorisés — environ huit minutes ;
vivacité toutes les 30 s). `startup_probe_config` et `health_check_config`, également dans ce groupe, ne
sont pas utilisés. `/up` est le chemin de santé non authentifié de DocuSeal ; l'enregistrement du 2026-09-11 montre qu'il
répond 200 via l'URL publique, il convient donc également à un test de disponibilité. Comme les valeurs par défaut maintiennent
une instance au chaud, le test de disponibilité n'entraîne pas de coût supplémentaire ici.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/up", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "docuseal-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/up"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/up` par rapport à l'hôte du service (ou au
nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-docuseal-request-volume`. Dans la console,
**Monitoring → Uptime checks** (tests de disponibilité) montre le test réussi depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- La sonde de démarrage autorise déjà environ huit minutes, ce qui suffit pour un premier démarrage qui migre le
  schéma ; ne la raccourcissez pas.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/up"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 1      # only if you are not keeping Lab 4's warm instance
```

---


---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module dirait à DocuSeal concernant Redis, et pourquoi cette option est désactivée.

**Ce que vous allez faire :** lire les variables Redis injectées · changer le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis/Memorystore. DocuSeal ne nécessite pas Redis (il stocke l'état dans PostgreSQL), donc laissez sur false. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est true. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**DocuSeal et Redis.** Redis est désactivé par défaut, et la description propre au module indique que DocuSeal
n'en a pas besoin : la configuration partagée ne définit aucune variable Redis, et DocuSeal conserve son état
dans PostgreSQL. L'activer injecte `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL`. Le comportement de l'image
DocuSeal lorsqu'elle trouve `REDIS_URL` n'a pas été testé ; effectuez donc cette étape sur un déploiement de test et
annulez-la.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` en tant que référence de secret — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- Laissez `enable_redis = false` (la valeur par défaut) pour DocuSeal.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

Les variables Redis et le secret d'authentification sont supprimés.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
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

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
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

2. **Mettre à l'échelle** en modifiant les valeurs de l'instance min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job de base de données** lorsque les identifiants et la base de données se désynchronisent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` se relancent également à chaque **Update**.

6. **Effectuer une sauvegarde avant des modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée disposant généralement uniquement d'une IP privée, utilisez **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe depuis `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service "always-on" (toujours actif) mobilise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez l'échelle avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux (Logging → Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou 404 du trafic entrant (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Faites de même pour `$SERVICE-docuseal-prepare`, qui crée l'administrateur.
- **L'application a perdu son URL Redis :** le paramétrage de `redis_auth` supprime `REDIS_URL` (Lab 21).
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` via le frontal ; utilisez un chemin desservi par l'application (Lab 14). Aucun test de disponibilité du tout : le service passe à zéro instance.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gard-fous se déclenchent avant qu'aucun changement ne soit effectué (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges
propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 6 | Secret `docuseal-lab-marker` que vous avez créé | `gcloud secrets delete docuseal-lab-marker --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à DocuSeal pour les tâches 3 à 6 {#docuseal-specific-notes-for-tasks-36}

- **Coût.** Les valeurs par défaut maintiennent une instance de 2 vCPU / 4 GiB allouée en permanence. Le lab 4 montre comment
  passer à zéro si un démarrage à froid et des e-mails ou webhooks tardifs sont acceptables.
- **Mises à niveau.** Définissez `application_version` sur un tag DocuSeal plus récent (Lab 3). Exportez d'abord
  la base de données (Lab 7) — les migrations ne s'exécutent que vers l'avant.
- **La révision ne devient jamais prête.** Lisez les lignes `cloud-entrypoint` dans les journaux. Le service doit
  se connecter via l'IP privée avec `sslmode=require` ; si vous avez activé `enable_cloudsql_volume`,
  le point d'entrée bascule vers le format socket, que l'analyseur d'URL de Rails rejette — désactivez-le. Une ligne indiquant que le site n'a pas d'utilisateurs signifie que le job `docuseal-prepare` n'a pas créé
  l'administrateur : consultez les journaux de ce job et relancez le déploiement.
- **Chaque chemin renvoie la page 404 de Google sans aucun journal de requête.** L'autorisation d'appel public est
  manquante ; vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers`.
- **Les documents disparaissent après un redémarrage.** `enable_nfs` a été désactivé ou `nfs_mount_path` s'est déplacé
  hors de `/data/docuseal` (Lab 11).
- **Suppression.** La suppression du déploiement supprime la base de données DocuSeal, `SECRET_KEY_BASE` et les
  buckets du module ; les documents présents sur le partage NFS sont supprimés avec le répertoire de partage de l'application. Les documents signés
  peuvent constituer des enregistrements que vous devez conserver — exportez d'abord la base de données et copiez le partage.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. |
| `credit_cost` | `175` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé dans ce module d'application. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Non référencé dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | `""` | Oui | Point de terminaison HTTP Elasticsearch pour la recherche textuelle Docuseal. Défini sur la sortie elasticsearch_endpoint de Elasticsearch_GKE (ex. : 'http://10.0.0.20:9200'). Laissez vide pour désactiver Elasticsearch. |
| `elasticsearch_username` | `""` | Oui | Nom d'utilisateur pour l'authentification Elasticsearch. Laissez vide lorsque xpack.security.enabled est à false. |
| `elasticsearch_password_secret` | `""` | Oui | ID de secret Secret Manager contenant le mot de passe Elasticsearch (émis en tant qu'elasticsearch_password_secret_id par le module Elasticsearch). Lorsqu'il est défini, injecté sous forme de ELASTICSEARCH_PASSWORD et le socle accorde au compte de service de la charge de travail le rôle secretAccessor. Laissez vide pour un cluster non authentifié. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Nom lisible par l'humain pour l'UI de la plateforme et les tableaux de bord. |
| `application_description` | voir `variables.tf` | Yes | Description enregistrée sur le service Cloud Run. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run supplémentaires déployés aux côtés de l'application principale (modèle sidecar tel qu'un Redis, un worker ou un proxy dédié). L'URL de chacun peut être injectée dans l'application principale via output_env_var_name. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod, ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des additional_services (services séparés). Le conteneur principal (proxy d'entrée) démarre après chaque sidecar dont le paramètre startup_tcp_port est défini. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume Cloud Run utilisé pour le montage NFS. À surcharger lorsqu'un déploiement nécessite un second partage NFS avec un nom de volume distinct. (ex. : 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `application_database_name` | `"crappdb"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application sous forme de variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_db') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par souci de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"crappuser"` | Yes | Nom d'utilisateur de la base de données créé pour l'application. Injecté dans l'application sous forme de variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (ex. : 'app_user') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) déduisent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par souci de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de PostgreSQL. La liste et l'indicateur d'activation sont normalement injectés à partir de la configuration du module d'application lors d'un appel depuis un wrapper. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation des plugins MySQL listés dans mysql_plugins une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante de MySQL. Utilisé uniquement pour la validation des entrées. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'avorter. Borne les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`. Définissez cette valeur au moins sur le produit du temps d'attente du job par ses tentatives (max_retries + 1), plus une marge. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez DocuSeal sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime et mise à l'échelle | Dimensionnez le CPU et la mémoire, décidez si DocuSeal doit rester actif en permanence (always on) et répartissez le trafic entre les révisions |
| Lab 5 — Ingrédients, VPC et IAP | Contrôlez qui peut accéder à l'URL `run.app` et ajoutez la connexion Google en amont de DocuSeal |
| Lab 6 — Variables d'environnement et secrets | Injectez des variables d'environnement en clair et provenant de Secret Manager, et observez les valeurs nommées avec des identifiants migrées automatiquement vers Secret Manager |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placez un équilibreur de charge HTTPS global, un WAF et un CDN en amont de DocuSeal, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajoutez des buckets et un montage GCS Fuse, et prouvez qu'un document importé survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Découvrez quels paramètres de base de données sont actifs et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Enchaînez votre propre job après le job `db-init` et ajoutez un job nocturne qui indique la taille du stockage des documents |
| Lab 14 — Observabilité et santé | Ajustez les sondes de DocuSeal, créez un test de disponibilité (uptime check) et une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir exactement quelles variables Redis le module injecte, et comment la définition de `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
