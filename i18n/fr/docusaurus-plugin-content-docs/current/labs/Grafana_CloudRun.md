---
title: "Grafana on Cloud Run — Guide du lab"
description: "Lab pratique : déployer Grafana sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Grafana_CloudRun.md @ 3ab7d334 sha256:21aa2a28fe16 -->

# Grafana sur Cloud Run — Guide du lab {#grafana-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Grafana_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (Tâches 1 à 2) environ 25 à 35 minutes, dont une grande partie d'attente pour le build d'image et le premier déploiement ; chaque lab de fonctionnalité 5 à 45 minutes ; l'ensemble du lab de bout en bout environ 6 à 7 heures.

Grafana est une plateforme d'observabilité et d'analyse open source : tableaux de bord, requêtes de sources de données et alertes. Le module **Grafana sur Cloud Run** construit une image de wrapper légère avec Cloud Build (`FROM grafana/grafana:<application_version>`, par défaut `13.4.1`, plus `bash`, `curl`, `jq` et un script de démarrage) et l'exécute en tant que service Cloud Run v2 (gen2, 1 vCPU / 2 Go, processeur basé sur les requêtes, 0 à 5 instances) à l'écoute sur le port **3000**. Grafana conserve son état — utilisateurs, tableaux de bord, sources de données, règles d'alerte — dans une **base de données PostgreSQL sur Cloud SQL** : le wrapper définit `GF_DATABASE_TYPE=postgres`, et le script de démarrage associe les variables `DB_*` du socle aux paramètres `GF_DATABASE_*` de Grafana. Sur Cloud Run, il se connecte via l'**IP privée de l'instance avec `sslmode=require`**, et non via le socket Cloud SQL monté, car le pilote de Grafana ne peut pas analyser le chemin du socket. Il s'agit d'un wrapper léger : les éléments spécifiques à Grafana (le Dockerfile et le script de démarrage, les sondes `/api/health` et un bucket `grafana-data`) proviennent de la configuration partagée de l'application Grafana, et tout le reste — la mise en réseau, la base de données et son mot de passe, les jobs, la sécurité et la surveillance — provient du module socle App_CloudRun.

> **Administrateur.** Le module génère le premier mot de passe de l'utilisateur `admin` et le conserve dans Secret Manager. Lisez-le à cet endroit et modifiez-le lors de votre première connexion (Tâche 2).

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de tableau de bord de Grafana. Il s'agit de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Tronc commun (Tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut, la vérifier et sécuriser le compte administrateur. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observation, dépannage et suppression (Tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Grafana avec les valeurs par défaut, modifier le mot de passe administrateur et identifier toutes les ressources créées | 25 à 35 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Grafana sous son propre compte de service au lieu de celui partagé par le locataire | 20 à 25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et retracer la nouvelle image et révision produites | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur/la mémoire, maintenir l'évaluation des règles d'alerte de Grafana, supprimer les démarrages à froid (cold starts) et répartir le trafic entre les révisions | 30 à 40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et intégrer la connexion Google en amont de Grafana | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et étiqueter/annoter le service | 20 à 30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment s'exécuterait une restauration | 20 à 30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40 min ou plus (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application | 20 à 30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer Grafana derrière un équilibreur de charge HTTPS mondial, un WAF et un CDN, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse, et prouver que les tableaux de bord de Grafana survit à une nouvelle révision | 25 min | Minime | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de l'application, y ajouter des alias de variables d'environnement et exécuter une rotation automatique des mots de passe de bout en bout | 30 à 40 min | Faible | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation et un job planifié qui vérifie la santé de Grafana | 25 min | Minime | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes de Grafana, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Minime | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20 à 30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer Grafana à partir de la plateforme RAD, sécuriser son compte administrateur et localiser chaque ressource provisionnée.
- Expliquer où Grafana conserve son état sur Cloud Run et comment il accède à sa base de données Cloud SQL.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE`, `SERVICE_URL` et `DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Update with advanced mode.** Sur la page **Deployments** (Déploiements), ouvrez votre déploiement, cliquez sur **Update** (Mettre à jour), cochez **Enable advanced mode** (Activer le mode avancé) pour afficher tous les groupes, modifiez les valeurs selon les noms du lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des logs en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms des champs correspondent aux noms de variables.
- **Update-safe vs not.** Les champs signalés comme sûrs pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources (par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez la section *Étape 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** (Appliquer la sécurité des mises à jour) du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Plan-time rejection is expected and instructive.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au moment du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le garde-fou qui fonctionne.
- **One lab at a time.** Appliquez, vérifiez, puis effectuez un **Revert** (Retour arrière) avant de commencer le lab suivant, sauf si un lab indique qu'un autre s'appuie dessus. Une liste que vous transmettez (jobs, buckets, volumes) remplace celle du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module sont conservés, sauf si vous donnez à une entrée le même nom.
- **Verify by reading the deployed object back.** Un apply réussi (en vert) prouve uniquement que Terraform s'est terminé. Chaque étape *Verify* lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste l'point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'étaient appliqués correctement mais n'avaient eu aucun effet ; la relecture est le seul signal fiable.
- **Group 0 variables are never shown on the form** — elles sont définies par la plateforme ou par un module conteneur (wrapper). Consultez l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Grafana (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme build l'image Grafana dans Cloud Build, crée le mot de passe de la base de données dans Secret Manager, exécute le job `db-create` du socle (qui crée le rôle et la base de données) et démarre le service. Grafana crée son propre schéma lors de son premier démarrage. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et le build de l'image occupent la majeure partie du temps ; ces deux étapes sont ignorées lorsque `Services_GCP` fournit déjà la base de données et que l'image est en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~grafana" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 2 Go, mise à l'échelle à zéro (`min_instance_count = 0`), jusqu'à cinq réplicas, facturation du processeur basée sur les requêtes, sondes de démarrage et de vivacité HTTP sur `/api/health`, socket Cloud SQL monté sur `/cloudsql` (Grafana ne l'utilise pas), ni NFS ni Redis, le bucket `gcs-$SERVICE-grafana-data` (rien ne le monte), ainsi que le bucket de sauvegardes du socle et un export de base de données nocturne.

*Baseline : l'enregistrement de test Cloud Run du 2025-08-15 — la configuration par défaut s'est appliquée proprement et a servi du trafic.*

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. (par ex., 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par tous les modules déployés pour le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex. prod, dev, t1) — la limite est fixée par la limite de 30 caractères des ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Grafana est opérationnel et peut joindre sa base de données :

   ```bash
   curl -s "$SERVICE_URL/api/health"; echo
   # Grafana's health API: {"commit":"…","database":"ok","version":"13.4.1"}
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$SERVICE_URL/"   # a redirect to /login
   ```

   `/api/health` est public et renvoie `"database": "ok"` uniquement lorsque Grafana peut interroger sa base de données, ce qui prouve la connexion à Cloud SQL ainsi que le bon fonctionnement du processus. La première requête après une période d'inactivité subit un démarrage à froid de plusieurs secondes.

2. Vérifiez la manière dont Grafana a été connecté à la base de données :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "GF_DATABASE_TYPE|DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASS"
   ```

   Attendu : `GF_DATABASE_TYPE = postgres` ; `DB_HOST` est le répertoire du socket `/cloudsql/<project>:<region>:<instance>` ; `DB_IP` est l'IP privée de l'instance ; `DB_NAME` et `DB_USER` sont les noms que le socle a dérivés du nom du service ; le mot de passe est une référence de secret. Le script de démarrage transforme ces éléments en `GF_DATABASE_HOST=<DB_IP>:5432` et `GF_DATABASE_SSL_MODE=require` à l'intérieur du conteneur.

3. **Sign in.** Le module a généré le mot de passe de l'utilisateur `admin`. Lisez-le, ouvrez `$SERVICE_URL` et connectez-vous, puis modifiez le mot de passe dans votre profil :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~grafana-admin-password" --format="value(name)" | head -1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   La sortie `admin_password_secret` désigne le même secret. Il ne contient que le *premier* mot de passe : Grafana le lit lorsqu'il crée l'utilisateur dans une base de données vide, de sorte qu'une modification ultérieure du secret ne change pas le compte.

4. Découvrez ce que la baseline a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # the DB password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # db-create, db-export
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # grafana-data, backups
   gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"   # the nightly export
   ```

   **Grafana connaît son URL publique.** Le module lui transmet l'adresse du site, de sorte que les liens dans les notifications d'alerte, les invitations par e-mail et les callbacks OAuth pointent vers cet endroit. Définissez `GF_SERVER_ROOT_URL` (Lab 6) uniquement lorsque les utilisateurs utilisent une autre adresse.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Grafana sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière IAM-deny facultative et pourquoi elle nécessite un accès au niveau de l'organisation.
**Durée :** 20–25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — le seul propriétaire (Owner) d'un projet ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM et recevant les notifications d'alerte. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes sous forme de paires clé-valeur appliquées à toutes les ressources créées par ce module. (par ex., &#123; env = "prod" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte cloudrun-sa-&lt;tenant> partagé par le locataire. Le compte dédié ne reçoit que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application ; il ne peut donc pas lire les secrets des autres applications, et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application qui exécute des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Basculer un déploiement en cours d'exécution peut perturber une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, service et jobs sont étiquetés, et une politique de refus IAM (deny policy) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé du locataire perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur doit disposer des rôles roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes qui peuvent toujours accéder aux ressources isolées de cette application lorsque fence_enabled est activé : la personne qui effectue le déploiement et les administrateurs de secours (break-glass). (par ex., ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "obs" } # lowercase keys/values
dedicated_service_account_id = "grafana-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles attributions IAM et à la création du compte dédié (créé lors de la première utilisation), à des canaux de notification et trois stratégies d'alerte, à des modifications d'étiquettes sur les ressources existantes ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: grafana-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~grafana-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-grafana-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Grafana still works under the new identity (DB password secret + Cloud SQL reachable)
curl -s "$SERVICE_URL/api/health"; echo   # "database": "ok"
```

*Vérifié le `Odoo_CloudRun` ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé du locataire : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet aux secrets de toutes les applications du locataire ; le compte dédié est limité aux secrets de cette application, ce qui l'empêche de lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour observer l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (visite guidée en lecture seule si vous ne disposez pas des rôles d'organisation).** Avec `fence_enabled = true`, le plan commence par sonder les permissions de l'identité qui effectue le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, **l'opération échoue au moment du plan** avec un message indiquant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une politique de refus qui bloque tous les principals à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; effectuez cette opération pendant une période creuse. Effacer ce champ remet Grafana sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié au cycle de vie de l'application) ; le compte partagé du locataire ne l'est pas.
- `support_users` sont de véritables attributions IAM sur le projet, et non de simples destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Le retour arrière (revert) du compte crée une nouvelle révision s'exécutant sous le compte partagé ; le compte dédié est supprimé par l'apply.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier le nom et la version de l'application, et suivre le déploiement d'une mise à niveau de version jusqu'à obtenir une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · incrémenter `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"grafana"` | **Non** | Identifiant interne de l'application. Doit être en minuscules et sans espaces. (ex. : 'grafana') |
| `display_name` | `"Grafana Dashboards"` | Oui | Nom convivial de l'application. (ex. : 'Grafana Dashboards') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"13.4.1"` | Oui | Tag de version de Grafana. À incrémenter pour déclencher un nouveau build d'image et une nouvelle révision. (ex. : '13.4.1') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name        = "Grafana (lab)"                       # see below: accepted but not used
description         = "Grafana lab walkthrough"             # becomes the Cloud Run service description
application_version = "NEW_TAG"                             # was 13.4.1 — forces a new build + revision
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update** avec le mode avancé. Le changement de version lance Cloud Build (~3–5 min) et crée une nouvelle révision ; la description met à jour le service en place. Au premier démarrage, la nouvelle version migre le schéma de base de données de Grafana. Rien n'est détruit.

Remplacez `NEW_TAG` ici et ci-dessous par un tag Grafana plus récent que 13.4.1 présent sur Docker Hub (`grafana/grafana`), sinon le build échouera. S'il n'y en a pas encore, omettez cette ligne. Ne revenez jamais à une version plus ancienne : la base de données est migrée au premier démarrage de la nouvelle version.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/grafana:NEW_TAG (or @sha256 digest of it)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect NEW_TAG

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

`curl -s "$SERVICE_URL/api/health"` indique désormais `"version":"NEW_TAG"` et `"database":"ok"`, et vos tableaux de bord ainsi que votre mot de passe administrateur restent inchangés — ils résident dans Cloud SQL, et non dans le conteneur.

**`display_name` est accepté mais n'est pas utilisé.** Le wrapper le transmet à une entrée du socle (foundation) que les déploiements appelés par le wrapper ignorent, et la configuration de Grafana ne définit aucun nom d'affichage propre ; par conséquent, le tableau de bord de surveillance du socle conserve le titre générique *Cloud Run Application*. *Code uniquement : lu depuis `Grafana_CloudRun/main.tf` et `App_CloudRun/modules.tf`.*

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et appliquez à nouveau (*re-apply*) : le tag `latest` est réutilisé, il est donc impossible de deviner ce qui s'exécute d'après le tag. Lisez plutôt le **digest** (condensé) de l'image à partir de la révision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Appliquez à nouveau avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une recompilation nécessite un changement de version.
- **Ne déplacez pas `application_version` en arrière** au-delà d'une version qui a déjà démarré : Grafana migre sa base de données vers l'avant au démarrage et ne prend pas en charge l'exécution d'une version plus ancienne avec un schéma plus récent. Faites d'abord un instantané de la base de données (Lab 7).

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service, une base de données, des buckets et des secrets flambant neufs, tout en abandonnant ou en détruisant les anciens.
- La somme de `application_name` et `tenant_id` doit respecter la limite de 63 caractères pour les noms — une vérification lors de l'établissement du plan (*plan-time*) rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `display_name = "Grafana Dashboards"` et `description = "Grafana - Open-source observability and analytics platform"`. Laissez `application_version` à la valeur incrémentée ; ne la rétablissez pas (voir ci-dessus).

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Grafana, maintenir l'évaluation de ses règles d'alerte, supprimer les démarrages à froid (cold starts) et effectuer un déploiement sécurisé avec répartition du trafic (traffic splitting).

**Vous allez :** augmenter le CPU et la mémoire · passer à un CPU toujours alloué et à une instance chaude · comprendre
ce que signifie la présence de plusieurs instances pour les alertes · étiqueter et répartir le trafic entre révisions.
**Temps :** 30–40 min · **Coût :** oui — `min_instance_count = 1` avec un CPU toujours alloué facture
une instance 24h/24 (environ 40 $ US supplémentaires par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `"custom"` | Oui | Mode d'obtention de l'image de conteneur. Utilisez 'custom' pour compiler à partir du Dockerfile du module, ou '' pour déployer directement l'image officielle. |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur. Laissez vide pour utiliser l'image Grafana par défaut. (ex. : 'us-docker.pkg.dev/my-project/my-repo/grafana:13.4.1') |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU par instance de conteneur. (ex. : '1000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire par instance de conteneur. (ex. : '2Gi') |
| `cpu_always_allocated` | `false` | Oui | Si défini sur true, le CPU est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Valeur par défaut : false (Grafana sert les tableaux de bord à la demande) ; définissez sur true si vous dépendez de l'évaluation des règles d'alerte unifiées (*unified-alerting*, exécutée selon une planification interne au processus). |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances Cloud Run. Valeur par défaut : 0 (réduction à zéro ou *scale-to-zero*) : le cœur de Grafana repose sur le modèle requête/réponse (les tableaux de bord s'affichent au chargement), il ne coûte donc rien lorsqu'il est inactif, au prix d'un démarrage à froid d'environ 10 à 20 s lors de la première requête suivant l'inactivité. Définissez sur 1 pour qu'il reste toujours chaud — configurez également 1 conjointement avec cpu_always_allocated=true si vous activez le système d'alerte interne de Grafana, qui doit évaluer les règles sans requête entrante. (ex. : 0) |
| `max_instance_count` | `5` | Oui | Nombre maximal d'instances Cloud Run. Sert de plafond de coûts. (ex. : 5) |
| `container_port` | `3000` | Oui | Port TCP sur lequel Grafana écoute à l'intérieur du conteneur. Valeur par défaut : 3000. |
| `execution_environment` | `"gen2"` | Oui | Environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour NFS et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête Cloud Run unique. Plage valide : 0–3600. (ex. : 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour des connexions sécurisées par socket Unix vers Cloud SQL PostgreSQL. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource du service Cloud Run. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run pour les déploiements canary. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour acheminer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. (ex. : 'http1' ou 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. |

**Ce qui s'applique ici.** Grafana rend les tableaux de bord à la demande, de sorte que le mode par défaut *scale-to-zero* ne coûte rien en cas d'inactivité. Le système d'**alerte** de Grafana fonctionne différemment : les règles d'alerte sont évaluées selon une minuterie au sein du processus en cours d'exécution. Avec `min_instance_count = 0`, aucune instance n'existe après environ 15 minutes sans trafic ; par conséquent, aucune règle n'est évaluée et aucune notification n'est envoyée tant qu'un utilisateur n'ouvre pas Grafana. Si vous utilisez les alertes, maintenez une instance chaude **et** allouez-lui du CPU entre les requêtes.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster dashboards with many panels
memory_limit         = "2Gi"
cpu_always_allocated = true      # alert rules are evaluated with no inbound request
min_instance_count   = 1         # an instance always exists to evaluate them
max_instance_count   = 1         # one evaluator: see "Watch out for"
timeout_seconds      = 600       # long-running queries and CSV exports
service_labels       = { tier = "observability" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 600`, ainsi que votre libellé et votre annotation. Confirmez ensuite qu'une instance reste chaude : attendez 20 minutes sans trafic et chronométrez une requête — elle devrait répondre en largement moins d'une seconde, évitant ainsi un démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"
```

Pour vérifier le fonctionnement des alertes sans trafic, créez une règle d'alerte dans Grafana avec un point de contact que vous pouvez surveiller, laissez le navigateur fermé et vérifiez que le point de contact reçoit la notification.
*Non mesuré sur Grafana. Les paramètres de runtime eux-mêmes sont vérifiés sur `Odoo_CloudRun`.*

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / canary.** Listez les révisions, puis envoyez 10 % du trafic vers la plus récente et maintenez 90 % sur la précédente, avec un tag stable pour chacune :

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
  chaque tag obtient sa propre URL (`https://canary---...run.app`). Les entrées dont la somme n'est pas égale à 100, ou une entrée REVISION sans `revision`, font échouer le plan. Les deux révisions partagent une base de données unique, évitez donc de faire un canary sur un changement de **version** de Grafana de cette manière (Lab 3).
- **`enable_cloudsql_volume = false`** supprime le montage du socket `/cloudsql`. Grafana se connecte de toute façon via l'IP privée, le fonctionnement reste donc assuré. *Code uniquement : lu depuis `Grafana_Common/scripts/entrypoint.sh`.*
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation lors de l'établissement du plan (*plan-time validation*).

#### Points de vigilance {#watch-out-for-2}

- **Plus d'une instance duplique les notifications d'alerte.** Chaque instance Grafana évalue les règles d'alerte ; en l'absence des paramètres de haute disponibilité de Grafana pour les alertes (des pairs capables de se découvrir mutuellement, ce que les instances Cloud Run ne peuvent pas faire par défaut), chaque instance envoie sa propre notification.
- La valeur par défaut `max_instance_count = 5` convient parfaitement pour les tableaux de bord seuls. *D'après la documentation de Grafana ; non mesuré sur ce module.*
- `container_port` doit rester à 3000 — c'est le port sur lequel Grafana écoute.
- `cpu_always_allocated = true` sans `min_instance_count = 1` ne maintient pas les alertes actives : l'instance est tout de même supprimée en cas d'inactivité.
- `min_instance_count = 1` est ce qui rend possible le test de disponibilité du Lab 14 ; un retour à 0 supprime le test de disponibilité.
- `container_image_source`, `container_image` et `enable_image_mirroring` basculent du build personnalisé vers une image précompilée. Une image `grafana/grafana` standard ne contient pas le script de démarrage, ce qui empêcherait Grafana d'être informé de sa base de données. Conservez le build personnalisé.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "2Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 5
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (*revert*) crée une révision supplémentaire et stoppe la facturation continue.

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Grafana et exiger une connexion Google avant qu'une personne ne voie la page de connexion de Grafana.

**Vous allez :** restreindre l'accès entrant et observer l'erreur 404 spécifique · choisir un mode de trafic sortant · lire (ou appliquer) IAP et voir les garde-fous lors du plan.
**Durée :** 15 min (entrées/sorties) ; +15 min pour IAP · **Coût :** aucun · **Prérequis / configuration externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle quelles sources de trafic peuvent atteindre le service Cloud Run. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle quel trafic sortant est acheminé via le VPC. |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy pour exiger une authentification par identité Google avant d'accéder à Grafana. Recommandé pour les déploiements internes. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels autorisés à accéder via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. (ex. : ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par les accès entrants (aucune configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Aucun changement de base de données ou de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/api/health` renvoie `"database": "ok"`.

*Vérifié sur `Odoo_CloudRun` ; non rejoué sur Grafana.*

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Grafana.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoker et aucun `allUsers`.
- **Garde-fous, sans marque :** configurez `enable_iap = true` sans utilisateur, ou dans un projet sans écran de consentement. Le plan échoue avant toute modification. C'est voulu : activer IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Grafana accessible à personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Grafana (requêtes de sources de données, webhooks de notification, téléchargements de plugins) via Cloud NAT. Vérifiez que `/api/health` répond toujours. Les sources de données sur des IP privées dans le VPC sont accessibles dans les deux modes.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = accès entrant interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; la page *Page not found* de Grafana = chemin incorrect.
- IAP et Cloud CDN sont mutuellement exclusifs — ne combinez pas IAP avec `enable_cdn` du lab 10.
- IAP ajoute une connexion en amont de Grafana ; Grafana requiert toujours sa propre authentification derrière (ou peut faire confiance à l'en-tête d'identité d'IAP avec les paramètres d'authentification JWT de Grafana — *non couvert ici*).
- Avec IAP activé, les clients API et tout autre élément appelant Grafana en dehors d'un navigateur ont besoin d'identifiants IAP.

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

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en texte clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en texte clair nommée comme un identifiant en un secret · ajouter une annotation de service personnalisée et des labels de service.
**Durée :** 20-30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées à l'exécution. À utiliser pour la configuration Grafana non sensible telle que GF_SERVER_ROOT_URL, GF_SMTP_* ou les paramètres GF_AUTH_*. (ex. : &#123; GF_SERVER_ROOT_URL = "https://grafana.example.com" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. (ex. : &#123; GF_SECURITY_ADMIN_PASSWORD = "grafana-admin-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée non vide `environment_variables` dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte sous forme de secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création du secret avant de continuer. Plage valide : 0–300. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation des secrets dans Secret Manager. (ex. : '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service référencera (un réplica géré par l'utilisateur dans votre région, ce qui respecte les stratégies d'organisation restreignant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure — pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`.

*Vérifié sur `App_CloudRun` ; non rejoué sur Grafana.*

#### Pour aller plus loin {#explore-further-4}

- **Paramètres Grafana.** Chaque option Grafana peut être définie comme `GF_<SECTION>_<KEY>`. Deux options à connaître ici : `GF_SERVER_ROOT_URL`, uniquement lorsque des utilisateurs utilisent une adresse autre que `$SERVICE_URL` (tâche 2), et `GF_SECURITY_ADMIN_PASSWORD` dans `secret_environment_variables` (un secret que vous créez) afin que le mot de passe administrateur d'une base de données fraîchement créée ne soit pas `admin`. Grafana applique le second uniquement lors de la création de l'utilisateur administrateur. *Code uniquement.*
- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` par `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format lors du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (lab 12), aucune rotation n'est effectuée.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de la base de données de Grafana, en lancer une à la demande et voir comment se déroulerait une restauration.

**Vous allez :** modifier le planning et la conservation des sauvegardes · lancer une sauvegarde à la demande et trouver le fichier · découvrir l'impact d'un import sur un Grafana en production.
**Durée :** 20 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression cron pour les sauvegardes automatiques de la base de données en UTC. Laissez vide pour désactiver (ex. : '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans GCS (ex. : 7). |
| `enable_backup_import` | `false` | **No** | Déclenche un import unique de base de données pendant le déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **No** | Source de l'import de sauvegarde : 'gcs' ou 'gdrive'. |
| `backup_uri` | `""` | **No** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (ex. : 'sql', 'gz', 'tar'). |

**Ce qui s'applique ici.** Tout l'état de Grafana (utilisateurs, tableaux de bord, sources de données, règles d'alerte) se trouve dans sa base de données Cloud SQL, l'export `pg_dump` nocturne du socle constitue donc la sauvegarde de Grafana. Contrairement aux modules de référence, Grafana ne fournit pas de dump de validation, donc rien n'est importé sauf si vous envoyez un fichier vous-même. `backup_uri` est déclaré sur le formulaire de ce module mais n'est jamais transmis au socle ; l'import lit `backup_file` (un simple nom de fichier dans le bucket de sauvegardes) à la place.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job du planificateur et le paramètre de conservation du job de sauvegarde ; le service n'est pas touché (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : à partir de sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes) et à un nouveau fichier de dump dans le bucket.

*Vérifié sur `App_CloudRun` ; non rejoué sur Grafana.*

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (à lire avant d'essayer).** Envoyez un dump dans le bucket de sauvegardes, puis définissez `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<its filename>"` et `backup_format` pour correspondre au fichier. L'import s'exécute sur la base de données **en production** pendant que Grafana tourne ; ne restaurez que sur un déploiement que vous pouvez vous permettre de perdre, et définissez `enable_backup_import = false` juste après. *Code uniquement sur Grafana.*

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"*, et l'update échoue. Définissez `enable_backup_import = false` et relancez l'update.
- `backup_file` est un nom de fichier, pas un URI ; `backup_uri` n'a aucun effet sur ce module.
- Prenez un instantané avant une mise à niveau de version de Grafana (Lab 3) : la version suivante migre le schéma au démarrage.

#### Rétablir {#revert-5}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, voir ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une règle de validation au moment du plan sur les bascules Cloud Deploy · *(external)* connecter un dépôt GitHub et lancer un build sur un push · *(external)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub sous votre contrôle et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Deploy GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un trigger Cloud Build pour des builds automatisés sur un push GitHub. Nécessite github_repository_url et auth. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true (ex. : 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Yes | Personal Access Token GitHub pour l'authentification Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée du trigger Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Bascule CI/CD vers un pipeline Cloud Deploy Google Cloud managé avec des étapes de promotion. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Étapes de promotion ordonnées pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique de Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (sans configuration externe) :

```hcl
enable_binary_authorization = true
```

CI/CD (externe — uniquement si vous possédez un dépôt et des identifiants) :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). CI/CD ajoute la connexion, le lien vers le dépôt et le trigger (~3 min).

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

Attendez-vous à un trigger dont le nom contient votre tenant et le nom de votre application, ainsi qu'à un nouveau build (et réplica) pour chaque push sur la branche.

*Vérifié sur `App_CloudRun` ; non rejoué sur Grafana.*

#### Pour aller plus loin {#explore-further-6}

- **Règles de garde.** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au plan avec un message explicite.
- **Cloud Deploy** *(external)* : avec le trigger en état de marche, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` et les services des environnements `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape possède son propre service, sa propre base de données et ses propres jobs. Un déploiement préconstruit Cloud Deploy met en miroir son image comme le chemin direct.
- Le token GitHub n'est nécessaire que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le trigger et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils se sont exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql` — ce lab en crée un (`gs://<your-project-id>-lab-sql`).

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données Grafana après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL personnalisés. Requis lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. À activer uniquement lorsque des privilèges élevés sont nécessaires. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, afin qu'un ordre incorrect échoue clairement :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage buckets create "gs://$PROJECT-lab-sql" --project="$PROJECT" --location="$REGION"
gcloud storage cp 01-create.sql 02-insert.sql "gs://$PROJECT-lab-sql/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-project-id>-lab-sql"
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2 à 3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`. Les scripts s'exécutent dans la propre base de données de Grafana ; Grafana ignore les tables qu'il n'a pas créées, et `/api/health` indique toujours `"database": "ok"`.

**`nfs_instance_name` et `nfs_instance_base_name`** se trouvent dans ce groupe mais appartiennent à NFS (Lab 11) : le premier épingle un serveur NFS spécifique au lieu de celui découvert, le second nomme un serveur NFS que le module crée pour lui-même lorsqu'aucun n'existe. Tous deux n'importent qu'avec `enable_nfs = true`. *Code uniquement.*

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec des privilèges globaux à l'instance sur une instance **partagée**.
- Ne modifiez jamais les tables de Grafana de cette façon ; une migration ultérieure de Grafana pourrait échouer dessus. Utilisez l'API HTTP de Grafana pour ses données.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez le bucket que vous avez créé : `gcloud storage rm -r "gs://$PROJECT-lab-sql"`. La table `lab_order` reste dans la base de données ; elle est inoffensive.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Grafana derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web (WAF),
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder
à Grafana sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (le provisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle
de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active le WAF Cloud Armor devant un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). Nécessite application_domains. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. (par ex., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Le DNS doit pointer vers l'IP de l'équilibreur de charge. (par ex., ['grafana.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP (30). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (par ex., 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP (30). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Attendez-vous à environ 15 à 17 nouvelles ressources (règle de sécurité, NEG, service backend, mappage d'URL, IP globale,
certificat, proxy HTTPS, règles de transfert) et à une modification du trafic entrant (ingress) sur le service. L'apply prend
5 à 10 minutes ; le certificat géré doit ensuite devenir `ACTIVE`, ce qui peut prendre 15 à 60 minutes supplémentaires.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Grafana through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
incluent votre plage d'administration, les règles préconfigurées SQLi/XSS/LFI/RCE et un bannissement basé sur le débit, et les deux
URL de sonde renvoient **403**.

*Vérifié sur `Odoo_CloudRun` ; non re-exécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `grafana.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["grafana.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/login" | grep -i location`.
- Vérifiez les correspondances CDN avec `curl -sI "https://$LB_HOST/public/img/fav32.png" | grep -i -E "age|cache"`
  lors de requêtes répétées.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles du WAF mettent environ 5 à 10 minutes à se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la politique ne fonctionne pas.
- Connectez-vous via le nom d'hôte de l'équilibreur de charge, et non via l'URL `run.app` fermée, une fois que Cloud Armor est activé,
  et définissez `GF_SERVER_ROOT_URL = "https://<LB_HOST>/"` (Lab 6) pour que les liens dans les alertes et les e-mails l'utilisent.
- Le test de disponibilité (Lab 14) bascule sur le nom d'hôte de l'équilibreur de charge lorsque Cloud Armor est activé.
- Ne combinez pas CDN et IAP (Lab 5).

#### Rétablir {#revert-8}

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

La réversion supprime l'équilibreur de charge, la politique, le certificat et l'adresse IP, et rétablit le trafic entrant à votre
valeur `ingress_settings` (`all`). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse, et prouver que les tableaux de bord de Grafana survivent à une nouvelle révision parce qu'ils résident dans Cloud SQL, et non sur un volume.

**Vous allez :** ajouter un bucket et le monter · relire les points de montage · effectuer une séquence écriture-redémarrage-lecture sur un tableau de bord · comprendre le rôle des champs NFS pour Grafana.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** le mot de passe administrateur défini à la Tâche 2. Les deux options CMEK créent un trousseau de clés et des clés KMS ; elles n'ont pas été utilisées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Détermine si le module provisionne les buckets GCS. Définissez sur false lorsque les buckets sont gérés en externe. |
| `storage_buckets` | `[]` | **No** | Liste des buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **No** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run. Utile pour partager des tableaux de bord ou des plugins entre instances. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. |
| `gcs_volumes` | `[]` | **No** | Buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. Nécessite l'environnement d'exécution gen2. |
| `manage_storage_kms_iam` | `false` | **No** | Crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur. |
| `enable_artifact_registry_cmek` | `false` | **No** | Active le chiffrement CMEK pour les images de conteneur d'Artifact Registry. |

**Ce qui s'applique ici.** Grafana n'a besoin d'aucun volume : son état se trouve dans Cloud SQL. Le module crée tout de même `gcs-$SERVICE-grafana-data`, que rien ne monte, et `enable_nfs` est désactivé. La description du NFS (« partager des tableaux de bord ou des plugins entre instances ») est exagérée : les tableaux de bord sont déjà partagés via la base de données, et Grafana lit les plugins depuis `/var/lib/grafana/plugins`, et non depuis le `/mnt/nfs` par défaut.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab", storage_class = "STANDARD" },        # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from storage_buckets entry "lab"
  { name = "lab", bucket_name = "", mount_path = "/mnt/gcs-lab", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-lab` et déploie une nouvelle révision dotée du volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-lab at /mnt/gcs-lab, and /cloudsql
```

**Écriture, redémarrage et lecture sur un tableau de bord.** Créez un tableau de bord via l'API de Grafana, forcez une nouvelle révision et relisez-le :

```bash
read -rs GF_PW   # the admin password you set in Task 2
curl -s -u "admin:$GF_PW" -H "Content-Type: application/json" -X POST "$SERVICE_URL/api/dashboards/db" \
  -d '{"dashboard":{"title":"lab-durability","panels":[]},"overwrite":true}'; echo
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s -u "admin:$GF_PW" "$SERVICE_URL/api/search?query=lab-durability"; echo   # the dashboard is listed
```

Le tableau de bord survit car il correspond à une ligne dans Cloud SQL. (La **mise à jour** suivante supprime à nouveau la variable `LAB_RESTART` ; c'est sans conséquence.) *Non mesuré sur Grafana ; le montage GCS Fuse est vérifié sur `Odoo_CloudRun`.*

#### Pour aller plus loin {#explore-further-9}

- **NFS.** `enable_nfs = true` monte le serveur NFS partagé sur `nfs_mount_path` (`/mnt/nfs`).
  Grafana ne lit pas ce chemin, rien ne change donc dans Grafana ; il est principalement requis comme hôte Redis de repli (Lab 21). `execution_environment` doit rester `gen2`.
- `manage_storage_kms_iam = true` chiffre les buckets à l'aide d'une clé gérée par le client ; vérifiez avec `gcloud storage buckets describe "gs://gcs-$SERVICE-lab" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- Les plugins installés depuis l'interface utilisateur de Grafana ou `GF_INSTALL_PLUGINS` sont écrits à l'intérieur du conteneur et sont perdus lorsque l'instance est remplacée ; intégrez-les plutôt dans une image personnalisée.
- La suppression d'une entrée de `storage_buckets` entraîne la suppression de ce bucket et de son contenu (`force_destroy` est à true par défaut).

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-lab` et retire le point de montage. Supprimez le tableau de bord `lab-durability` dans Grafana si vous le souhaitez.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** identifier et utiliser l'identité de base de données de l'application, l'exposer sous les noms attendus par une application, et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** identifier quelles variables nomment réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · activer la rotation automatique des mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Moteur de base de données Cloud SQL à provisionner. Grafana nécessite PostgreSQL. (ex. : 'POSTGRES_15') |
| `db_name` | `"grafana"` | Yes | Nom de la base de données créée dans Cloud SQL pour Grafana. (ex. : 'grafana') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"grafana"` | Yes | Nom d'utilisateur de la base de données créé pour Grafana. (ex. : 'grafana') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de la base de données généré aléatoirement. Plage valide : 16–64. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données conserve toujours la précédente, et l'ancienne version est détruite, ce qui ne laisse aucune possibilité de retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job de création de la base de données soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même comportement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Yes | Déploie un job automatisé de rotation des mots de passe de base de données à l'aide de Cloud Run et Eventarc. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après la rotation du mot de passe avant de redémarrer Cloud Run. (ex. : 90) |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_user_env_var_name     = "MYAPP_DB_USER"
db_name_env_var_name     = "MYAPP_DB_NAME"
db_port_env_var_name     = "MYAPP_DB_PORT"
db_password_env_var_name = "MYAPP_DB_PASSWORD"
service_url_env_var_name = "APP_PUBLIC_URL"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Ajoute les alias (nouvelle révision), le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service dédié au gestionnaire de rotation (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_|APP_PUBLIC_URL"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais `MYAPP_DB_HOST = <private IP>` (égal à `DB_IP`). **Ils diffèrent intentionnellement** : une application connectée à l'alias se connecte en TCP à l'adresse IP privée et a besoin de `sslmode=require` ; une application lisant `DB_HOST` utilise la socket. `MYAPP_DB_PASSWORD` est une référence de secret. Grafana ne lit aucun de ces deux alias : son script de démarrage utilise `DB_IP` avec `sslmode=require`.

**`db_name` et `db_user`** (valeur par défaut `grafana`) ne renomment rien : le socle dérive `DB_NAME` et `DB_USER` à partir du nom du service. Les modifier laisse les deux inchangés. *Code uniquement : lecture depuis `App_CloudRun/main.tf`.*

Procédez maintenant à la rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s "$SERVICE_URL/api/health"; echo
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===`, une nouvelle version `ENABLED` dont la précédente est `DISABLED` (conservée pour le retour arrière), et `/api/health` rapportant toujours `"database": "ok"`. Les instances lisent le mot de passe au démarrage ; par conséquent, pour prouver qu'une instance *fraîche* utilise le nouveau mot de passe, forcez-en une : appliquez une **Mise à jour** avec une modification anodine (par ex. `environment_variables = { ROTATION_CHECK = "1" }`) et appelez à nouveau `/api/health`.

La rotation s'exécute également selon son propre calendrier : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `application_database_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé. Un bloc de validation sur une variable ne prouve pas qu'elle est consommée.
- `database_type = "NONE"` est proposé dans le formulaire, mais ne l'utilisez pas sur Grafana : le wrapper définit toujours `GF_DATABASE_TYPE=postgres` sans base de données vers laquelle pointer, ce qui ferait échouer le démarrage de Grafana au lieu de basculer sur sa base SQLite intégrée. *Code uniquement : lecture depuis `Grafana_CloudRun/grafana.tf`.*

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt les connexions en cas de modification sur un déploiement en cours d'exécution.** Cette action écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve l'ancien mot de passe. Pour rétablir la situation, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type` sur un déploiement en cours d'exécution.** Le formulaire l'autorise, mais cela bascule l'application vers un autre moteur (ou aucun), or Grafana est configuré exclusivement pour PostgreSQL ; vous redémarreriez avec un Grafana vide. Sur un socle `Services_GCP`, `MYSQL` exige également que le socle fournisse une instance MySQL, faute de quoi le plan échoue.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à un défaut TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Rétablissez les six champs `*_env_var_name` à `""` et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte de service du gestionnaire de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajoutez vos propres jobs uniques et récurrents autour de Grafana.

**Vous allez :** ajouter un job d'initialisation · ajouter un job planifié qui vérifie la santé de Grafana · exécuter le job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. |
| `cron_jobs` | `[]` | Oui | Tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |

**Ce qui s'applique ici.** Grafana n'embarque aucun job d'initialisation : le job `db-create` du socle prépare la base de données (il ne fait pas partie de cette liste), et Grafana crée son schéma lui-même au démarrage. Votre liste est donc complète ; rien d'autre n'est requis.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [{
  name = "lab-marker", description = "Print a marker during the deploy"
  image = "alpine:3.19", execute_on_apply = true
  command = ["/bin/sh", "-c"]
  args = ["echo 'lab init job ran'; date -u"]
  cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
cron_jobs = [{
  name = "health-check", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["curl"], args = ["-fsS", "<your $SERVICE_URL>/api/health"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-health-check` ainsi que le déclencheur du planificateur, et exécute le job d'initialisation. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
gcloud run jobs executions list --job="$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-health-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # Grafana's health JSON
```

Attendu : le job d'initialisation a réussi, le planificateur est `ENABLED` avec votre cron, et l'exécution manuelle consigne `"database": "ok"`. Une exécution qui cible un service mis à l'échelle à zéro le réveille également, de sorte que la première réponse peut prendre plusieurs secondes.

*Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et appliquez de nouveau : le job du planificateur devient `PAUSED`.
- Un job qui a besoin du mot de passe administrateur de Grafana peut le récupérer depuis un secret avec `secret_env_vars`.

#### Points de vigilance {#watch-out-for-11}

- Une requête planifiée vers Grafana ne maintient **pas** les alertes actives entre les exécutions (Lab 4).
- Les jobs d'initialisation contournent le point d'entrée du conteneur Grafana ; ce sont des conteneurs simples dotés de votre commande.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512 Mio ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Grafana, configurer un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/api/health` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run. L'endpoint /api/health de Grafana est disponible rapidement après le démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 12 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN`). |

**Ce qui s'applique ici.** Les sondes actives sont `startup_probe` (HTTP `/api/health`, délai de 30 s, jusqu'à 12 échecs) et `liveness_probe` (HTTP `/api/health` toutes les 30 s). `/api/health` est public et vérifie la base de données, de sorte qu'un échec de sonde indique que Grafana ou sa base de données est en mauvaise santé. `health_check_config` et `startup_probe_config` ne sont pas utilisés par ce module.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "grafana-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre politique d'alerte, et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité `$SERVICE-uptime-check` sur `/api/health` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique `$SERVICE-grafana-request-volume`. Dans la console, **Monitoring → Uptime checks** (Tests de disponibilité) montre que le test réussit depuis plusieurs régions en quelques minutes.

*Vérifié sur `Odoo_CloudRun` ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et appliquez de nouveau : le test de disponibilité est supprimé. C'est voulu — un test ciblant un service mis à l'échelle à zéro le signale soit comme arrêté pendant qu'il dort, soit le maintient actif et le facture silencieusement comme toujours en marche.
- Modifiez `startup_probe_config` et constatez qu'aucun changement n'apparaît sur la révision, ce qui confirme quels champs sont mis à jour en direct.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte qu'un test externe échouerait indéfiniment alors que le service est en bonne santé.
- `/api/health` échoue lorsque la base de données est inaccessible, ce qui fait qu'une panne Cloud SQL redémarre les instances Grafana via la sonde de vivacité. Augmentez `failure_threshold` si de brefs incidents de base de données provoquent des redémarrages.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis, et comment la définition d'un mot de passe modifie ce comportement.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis pour le stockage des sessions ou le cache de Grafana. Lorsque cette option est vraie et qu'aucun redis_host n'est fourni, utilise par défaut l'IP du serveur NFS. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque enable_redis est vrai. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis (par exemple '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour Redis. Laissez vide si l'authentification n'est pas requise. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| défini | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` sous forme de référence secrète — **pas de `REDIS_URL`** |

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

*Vérifié sur `App_CloudRun` ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a pas d'hôte sur lequel se replier.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit uniquement `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application incapable de se connecter alors que le déploiement réussit.
- **Grafana ne lit aucune variable `REDIS_*`.** Activer Redis ici ne change rien dans Grafana. Pour utiliser Redis comme cache distant de Grafana, configurez-le vous-même dans le Lab 6 : `GF_REMOTE_CACHE_TYPE = "redis"` et `GF_REMOTE_CACHE_CONNSTR = "addr=<REDIS_HOST>:6379,pool_size=100,db=0"`. Grafana conserve ses sessions dans sa base de données, de sorte que plusieurs instances fonctionnent sans Redis. *Code uniquement.*
- La valeur par défaut `redis_host = ""` se replie sur le serveur NFS, de sorte que `enable_redis = true` nécessite `enable_nfs = true` ou un hôte explicite.

#### Rétablir {#revert-13}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` est rétabli et le secret d'authentification est supprimé.

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement s'il a été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id` et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur vrai, les violations VPC-SC sont enregistrées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les Cloud Audit Logs détaillés pour tous les services GCP pris en charge dans le projet. |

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

**Update** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal indique `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **même si vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée.

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié le `App_CloudRun` ; non réexécuté sur Grafana.*

#### Pour aller plus loin {#explore-further-14}

- Lisez un secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) et trouvez l'entrée DATA_READ correspondante dans l'Explorateur de journaux — elle n'existe qu'avec la journalisation d'audit activée.

#### Points de vigilance {#watch-out-for-14}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP est absente des niveaux d'accès.
- Avec un `admin_ip_ranges` vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement —
   le module gère les spécifications du service, la mise à l'échelle est donc une modification de configuration, et non une
   modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le lab 4.

3. **Mettez à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page de détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le lab 3.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancez le job de base de données** lorsque les identifiants et la base de données divergent (par exemple après un changement de longueur de mot de passe) : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`, puis forcez une nouvelle révision pour que Grafana relise le mot de passe.

6. **Effectuez une sauvegarde avant les modifications risquées** — en particulier une mise à niveau de version de Grafana : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Ouvrez une session de base de données** pour inspection ou maintenance. L'instance partagée n'utilise généralement que des adresses IP privées, utilisez donc **Cloud SQL Studio** dans la console (base de données et utilisateur tels qu'indiqués dans `DB_NAME` / `DB_USER` à la tâche 2, mot de passe provenant de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une adresse IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="<DB_USER>" --database="<DB_NAME>"` fonctionne également. Préférez l'API HTTP de Grafana pour les données propres à Grafana.

8. **Attention aux quotas régionaux.** Un service permanent (always-on) monopolise le quota de processeur Cloud Run 24 h/24 et 7 j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'Explorateur de journaux :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-create\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur
   / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Règles (Policies).

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux (Logging) → Explorateur de journaux (Logs Explorer)** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur
du conteneur.

- **Révision malsaine / le service ne répond pas :** inspectez la dernière révision et ses
  journaux pour y trouver des erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de santé (startup probe) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreur 404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — erreur 404 de l'application, erreur 404 de Google (`run.invoker` manquant ou chemin géré par le frontal comme `/healthz`), ou erreur 404 d'entrée (ingress) (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **La page de connexion se charge mais Grafana dysfonctionne :** appelez `/api/health` ; `"database"` autre que `"ok"` signifie que Grafana ne peut pas joindre Cloud SQL. Lisez les journaux pour y trouver des erreurs `GF_DATABASE` / `pq:`.
- **La révision n'est jamais prête après un changement de version :** Grafana migre son schéma ou la migration a échoué ; lisez les journaux de la révision. Restaurez à partir de l'exportation effectuée avant la mise à niveau (Lab 7) en cas d'échec.
- **Mot de passe administrateur oublié :** il réside dans la base de données, et non dans un secret. Réinitialisez-le dans un job ponctuel exécutant `grafana cli admin reset-admin-password` avec les mêmes paramètres de base de données, ou restaurez une sauvegarde. *Code seulement.*
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que
  le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply ayant modifié `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. Une ligne `pg_hba.conf … no encryption` suivante est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-create" --project="$PROJECT" --region="$REGION"
  ```
- **Les alertes ne se déclenchent jamais quand personne n'utilise Grafana :** le service a vu son échelle réduite à zéro ; voir le Lab 4.
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` via le frontal ; utilisez `/api/health` (Lab 14). Aucun test de disponibilité du tout : le service est ramené à zéro instance.
- **Tableaux de bord manquants après un redémarrage :** ils résident dans Cloud SQL ; vérifiez que `DB_NAME` n'a pas changé (un `application_name` ou `tenant_id` modifié crée une nouvelle base de données vide) — voir le Lab 3 et le Lab 11.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur l'IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gardes se déclenchent avant toute modification (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** examinez l'historique de Cloud Build pour trouver le
  journal du build en échec sous Cloud Build → Historique (History).
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution et
  que tous les secrets référencés existent dans Secret Manager. Avec une barrière (fence) active, une identité extérieure à `fence_administrators` se voit refuser l'accès par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services permanents ; réduisez la voilure des autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les subtilités
spécifiques à chaque paramètre.

---

## Task 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue de suppression) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments qui n'appartiennent pas au module — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Le bucket `<your-project-id>-lab-sql` et les fichiers locaux `.sql` | `gcloud storage rm -r "gs://$PROJECT-lab-sql"` ; supprimez localement |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans incidence |
| Lab 10 | L'enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créés par le module s'ils étaient absents | ressources de projet partagé ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartenant à l'organisation ; non supprimée |

Si la destruction échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur (serverless) du service — attendez 20 à 30 minutes et relancez **Delete** (Supprimer).

---

**Notes de suppression spécifiques à Grafana.** La suppression du déploiement supprime la base de données de Grafana avec tout ce qu'elle contient — utilisateurs, tableaux de bord, sources de données, règles d'alerte. Exportez d'abord ce que vous souhaitez conserver : le dernier `pg_dump` depuis `gs://gcs-$SERVICE-backups/` (téléchargez-le avant que le bucket ne soit supprimé), ou les tableaux de bord au format JSON depuis Grafana (**Dashboards → Export** [Tableaux de bord → Exporter], ou `GET /api/dashboards/uid/<uid>`).

## Annexe — Variables de câblage de plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Mise à jour sécurisée | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe de ce module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Mappage explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit ce mappage (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels commutateurs create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; basculer vers Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et en aucun cas une demande qu'une chaîne de dépendances automatisée devrait initier d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque cette option est définie sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants du runner. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé — aucun effet dans ce module. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver. Définissez sur 0 pour désactiver le nettoyage. Non référencé dans ce module. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR au sein du pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service Cloud Run ne peut pas prendre en charge, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (d'entrée) démarre après chaque sidecar dont le port startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous forme de `<NAME>_URL` (ou `output_env_var_name`). L'accès par défaut est strictement interne (internal-only). |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données porte toujours le nom de `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom explicite pour l'interface utilisateur de la plateforme et les tableaux de bord. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit lui-même `gs://gcs-$SERVICE-backups/<file>`. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire (optionnel `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Idem ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module conteneur (wrapper) les fournit. |
| `health_check_config` | voir `variables.tf` | Oui | Sonde de vivacité ; redémarre le conteneur après `failure_threshold` (3) échecs toutes les `period_seconds` (30). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données s'exécute avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'au délai d'attente global du build. Définissez cette valeur au moins sur le produit du temps de tâche du job par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) en cas d'appel depuis un module conteneur (wrapper), et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Yes | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatiale), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module conteneur (wrapper), et non directement de cette variable. Définir cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur une fondation `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'utiliser la découverte. |
| `startup_probe_config` | voir `variables.tf` | Oui | Contrôle préalable avant qu'une instance ne reçoive du trafic. Champs : `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement & Isolation | Ajouter des destinataires d'alertes et des labels de coût, et exécuter Grafana sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit |
| Lab 4 — Runtime & Mise à l'échelle | Dimensionner le CPU et la mémoire, maintenir l'évaluation des règles d'alerte de Grafana, supprimer les démarrages à froid et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC & IAP | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de Grafana |
| Lab 6 — Variables d'environnement & Secrets | Injecter des variables d'environnement en clair et issues de Secret Manager, observer une variable nommée d'après des identifiants basculer automatiquement dans Secret Manager, et étiqueter/annoter le service |
| Lab 7 — Sauvegarde & Maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir comment s'exécuterait une restauration |
| Lab 8 — CI/CD & Intégration GitHub | Activer Binary Authorization et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée & SQL | Déposer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor, Domaines & Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN devant Grafana, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage & NFS | Ajouter un bucket et un point de montage GCS Fuse, et prouver que les tableaux de bord de Grafana survivent à une nouvelle révision |
| Lab 12 — Back-end de base de données | Trouver la base de données et les identifiants de l'app, y ajouter des alias de variables d'environnement et exécuter de bout en bout une rotation automatique de mot de passe |
| Lab 13 — Jobs & Tâches planifiées | Ajouter votre propre job d'initialisation ainsi qu'un job planifié qui vérifie la santé de Grafana |
| Lab 14 — Observabilité & Santé | Ajuster les sondes de Grafana, créer un test de disponibilité et une politique d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir exactement quelles variables Redis le module injecte, et comment le paramétrage de `redis_auth` les modifie |
| Lab 22 — Contrôles de service VPC & Journaux d'audit | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, tout en vérifiant s'il a réellement été créé |
