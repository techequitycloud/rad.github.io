---
title: "Gotify sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Gotify sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Gotify_CloudRun.md @ ce7fdd13 sha256:54da5a0e2989 -->

# Gotify sur Cloud Run — Guide de lab {#gotify-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Gotify_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 35 à 45 minutes, la plus grande partie étant constituée par l'attente du premier déploiement ; chaque lab de fonctionnalités 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Gotify est un serveur auto-hébergé permettant d'envoyer et de recevoir des notifications push : les applications publient des messages sur son API REST, et les clients (l'interface web, l'application Android ou tout autre client détenant un jeton) les reçoivent via un flux WebSocket. Le module **Gotify on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) écoutant sur le port 80, adossé à Cloud SQL for PostgreSQL 15. C'est un wrapper léger : les éléments spécifiques à Gotify proviennent de la configuration partagée de l'application Gotify — une image personnalisée construite à partir de `ghcr.io/gotify/server` dont le point d'entrée pointe la couche de base de données GORM de Gotify vers Cloud SQL (`GOTIFY_DATABASE_DIALECT = postgres` et une chaîne de connexion clé=valeur construite à partir des variables `DB_*` de la plateforme), le job `db-init` qui crée le rôle et la base de données, ainsi qu'un secret généré, le mot de passe de l'utilisateur initial `admin` (`GOTIFY_DEFAULTUSER_PASS`). Gotify crée ses propres tables au premier démarrage. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_CloudRun. Les messages, utilisateurs, applications et clients résident dans PostgreSQL ; les images d'application importées résident sous `/app/data`, que ce module monte à partir du serveur NFS partagé. Redis n'est pas utilisé.

Ce lab porte sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de messagerie de Gotify. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Core (tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion et un message de test. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Gotify avec les valeurs par défaut, se connecter en tant que `admin`, envoyer un message de test et trouver chaque ressource créée | 30–40 min | Base de référence (une instance toujours active) | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Gotify sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Barrière uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler `application_version` à une version de Gotify et tracer la nouvelle image et révision qu'elle produit | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, voir pourquoi Gotify exécute exactement une instance toujours active, surcharger le build de l'image et répartir le trafic entre les révisions | 30–40 min | Oui (l'instance toujours active est la valeur par défaut) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app`, placer la connexion Google devant Gotify et accorder un rôle supplémentaire au compte d'exécution | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Placer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de Gotify ; voir comment le serveur NFS est choisi | 20–30 min | Non | Un bucket et deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant Gotify, sur un domaine nip.io ou personnalisé | 30–45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse, et prouver que les images importées par Gotify se trouvent sur le partage NFS et non sur le disque du conteneur | 25 min | Faible | Options CMEK : un anneau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Gotify, voir quels paramètres les nomment réellement et exécuter une rotation automatique du mot de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajouter un Cloud Run Job planifié et un service Cloud Run compagnon, prouver que le compagnon n'est joignable que via le VPC, et voir quel job intégré s'exécute à côté du vôtre | 30–40 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Trouver laquelle des quatre configurations de sonde de Gotify est active, créer un test de disponibilité sur `/health` et ajouter une politique d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Restreindre le trafic entrant, acheminer tout le trafic sortant par le VPC, épingler le réseau et différencier les trois erreurs 404 de Cloud Run | 20–30 min | Non | Aucun |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Voir ce que les paramètres Redis injectent et confirmer que Gotify les ignore | 10 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Gotify depuis la plateforme RAD, connectez-vous en tant qu'utilisateur initial `admin`, envoyez un message via son API et localisez chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes
  de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la tâche
  1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail (utilisés pour lire l'API et l'environnement de la révision).

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
```

La tâche 1 ajoute `SERVICE`, `SERVICE_URL`, `DB_SECRET` et `ADMIN_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour avec le mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les données indiquées par le lab et validez. La mise à jour exécute le même pipeline de plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme sécurisés pour la mise à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** génère un avertissement indiquant que le changement peut détruire ou remplacer des ressources — par exemple un bucket, le mot de passe de la base de données ou l'équilibreur de charge. Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant que cette option n'est pas désactivée.
- **Le rejet au moment du plan (plan-time) est attendu et instructif.** Plusieurs labs vous demandent de soumettre volontairement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue au stade du *plan* avec une erreur nommant la variable et rien n'est modifié — c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis faites un **Revert** avant de commencer le lab suivant — sauf si un lab indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste du formulaire ; pensez donc à répéter vos propres entrées précédentes ainsi que celles par défaut du formulaire. Les jobs et volumes intégrés du module restent, sauf si vous donnez à une entrée le même nom.
- **Vérification par relecture de l'objet déployé.** Un apply réussi prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la stratégie en direct, ou teste le point de terminaison. Les tests de groupe sur ce module ont révélé plusieurs paramètres qui s'appliquaient proprement sans rien faire ; la relecture est le seul signal fiable.
- **Les variables du groupe 0 ne s'affichent jamais sur le formulaire** — elles sont définies par la plateforme ou par un module conteneur. Voir l'[annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Gotify (Cloud Run)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme construit l'image Gotify dans Cloud Build, crée le mot de passe de la base de données et le secret du mot de passe administrateur, exécute le job `db-init` (il crée le rôle et la base de données) et démarre le service. Lors de son premier démarrage, Gotify crée ses tables et l'utilisateur `admin`. Les premiers déploiements prennent environ **20–35 minutes** (Cloud SQL et le build de l'image représentent la majeure partie du temps ; les deux sont ignorés lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~gotify" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~gotify-admin-password" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "Admin secret: $ADMIN_SECRET"
   ```

   Le secret du mot de passe administrateur est nommé d'après le préfixe de **tenant** (`secret-<tenant-prefix>-gotify-admin-password`), et non d'après `$SERVICE`, ce qui explique pourquoi il est retrouvé par son suffixe.

La base de référence avec les valeurs par défaut : 1 vCPU / 512 Mo, **une seule instance qui ne passe jamais à zéro** (`min_instance_count = 1`, `max_instance_count = 1`) avec un processeur toujours alloué, des sondes de démarrage et de vivacité HTTP sur `/health`, la socket Cloud SQL montée sur `/cloudsql`, le partage NFS partagé monté sur `/app/data` (`enable_nfs = true`) et aucun bucket d'application (`storage_buckets = []`) ; le module socle ajoute son propre bucket de sauvegardes. `application_version = "latest"` effectue un build à partir de Gotify **2.9.1** : la configuration de Gotify épingle `latest` à cette version.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par exemple, 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Gotify est opérationnel et connecté à sa base de données :

   ```bash
   curl -s "$SERVICE_URL/health"    # expect {"health":"green","database":"green"}
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
   ```

   `/health` est ce que les sondes de démarrage et de vivacité appellent, et ce point de terminaison indique l'état de la base de données séparément, de sorte qu'une valeur `"database"` autre que `green` pointe vers Cloud SQL plutôt que vers Gotify. Les deux résultats proviennent de l'enregistrement du 12-09-2026.

2. Vérifiez ce que le câblage de démarrage a transmis à Gotify :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_NAME','DB_USER','DB_PASSWORD','GOTIFY_DEFAULTUSER_PASS','CLOUDRUN_SERVICE_URL')})"
   ```

   Attendu : `DB_HOST` est le répertoire de sockets Cloud SQL `/cloudsql/<project>:<region>:<instance>` (le pilote PostgreSQL de Gotify accepte un répertoire de sockets comme hôte, il se connecte donc via la socket avec `sslmode=disable`) ; `DB_NAME` et `DB_USER` sont les noms préfixés par le tenant créés par le socle (et non `gotify`) ; `DB_PASSWORD` et `GOTIFY_DEFAULTUSER_PASS` sont des références de secrets. `GOTIFY_DATABASE_DIALECT`, `GOTIFY_DATABASE_CONNECTION` et `GOTIFY_DEFAULTUSER_NAME` ne sont pas dans la révision : le point d'entrée les définit au démarrage.

3. Connectez-vous. Récupérez le mot de passe administrateur, ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que **`admin`** avec celui-ci :

   ```bash
   ADMIN_PASS=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   curl -s -u "admin:$ADMIN_PASS" "$SERVICE_URL/current/user"   # expect a JSON user with "admin":true
   ```

   Gotify applique `GOTIFY_DEFAULTUSER_NAME`/`GOTIFY_DEFAULTUSER_PASS` **uniquement lors de sa première initialisation d'une base de données vide**. Modifier le secret par la suite ne change pas le mot de passe — modifiez-le plutôt dans Gotify (**Users**). **Faites-le immédiatement après le déploiement :** le service est public, de sorte que toute personne découvrant le mot de passe administrateur peut lire tous les messages.

4. Envoyez un message — l'opération pour laquelle Gotify existe. Créez une application, publiez-y un message avec le jeton d'application et lisez-le avec vos identifiants utilisateur :

   ```bash
   APP_TOKEN=$(curl -s -u "admin:$ADMIN_PASS" -H "Content-Type: application/json" \
     -d '{"name":"lab-app","description":"lab"}' "$SERVICE_URL/application" \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['token'])")
   curl -s -X POST "$SERVICE_URL/message?token=$APP_TOKEN" -F "title=lab" -F "message=hello from the lab"
   curl -s -u "admin:$ADMIN_PASS" "$SERVICE_URL/message?limit=1"
   ```

   Le message apparaît également immédiatement dans l'interface web si elle est ouverte : l'interface maintient un flux WebSocket vers la même instance. Il s'agit des points de terminaison REST standard de Gotify ; aucune sortie de ceux-ci n'est citée dans l'enregistrement de test.

5. Découvrez ce que la ligne de base a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~gotify" --format="value(name)"
   # the DB password plus …-gotify-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "mountPath|server:|path:"    # /cloudsql and the NFS share at /app/data
   ```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Gotify sous son propre compte de service au moindre privilège à l'intérieur d'un projet partagé.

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
resource_labels              = { environment = "lab", team = "notifications" } # lowercase keys/values
dedicated_service_account_id = "gotify-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et au compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois politiques d'alerte, à des modifications de libellés sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: gotify-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~gotify-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Gotify still works under the new identity (secrets, DB and NFS all reachable)
curl -s "$SERVICE_URL/health"   # expect {"health":"green","database":"green"}
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; faites-le pendant une période creuse. Le supprimer remet Gotify sur le compte partagé. Les clients connectés perdent leur flux lorsque la nouvelle révision prend le relais et doivent se reconnecter.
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

> **Objectif :** versionner Gotify délibérément et suivre un changement de version jusqu'à une nouvelle image et une nouvelle révision.

**Vous allez :** définir un nom d'affichage et une description · épingler `application_version` à une version de Gotify et observer le déploiement d'un nouveau build et d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"gotify"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager (par ex., 'gotify', 'gotify-analytics'). |
| `application_display_name` | `"Gotify"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et dans la console Cloud Run (par ex., 'Gotify', 'Gotify Analytics'). |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application (par ex., « Gotify sur Cloud Run »). |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image de conteneur. Utilisez un tag préfixé par postgresql (par ex., « latest », « postgresql-v2.11.3 »). |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` choisit le tag `ghcr.io/gotify/server` sur lequel l'image est **construite** : la configuration de Gotify le transmet comme argument de build `GOTIFY_VERSION`, à l'exception du fait que `latest` est remplacé par la version épinglée **2.9.1**. Gotify publie des tags purement numériques tels que `2.9.1` ; la description de la variable (« un tag préfixé par postgresql… 'postgresql-v2.11.3' ») appartient à un autre produit et n'est pas correcte ici. La valeur est également le tag de l'image que le module pousse vers Artifact Registry, et le socle l'injecte en tant que `APP_VERSION`.
- `application_display_name` et `application_description` parviennent à la configuration de Gotify et étiquettent le service ; ils ne modifient rien de ce que Gotify affiche lui-même.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Gotify (lab)"                  # free text, safe to change any time
application_description  = "Gotify notification server - lab walkthrough"
application_version      = "<a Gotify release tag>"        # e.g. a tag published for ghcr.io/gotify/server; was "latest" (= 2.9.1)
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version lance Cloud Build (~3–5 min) et crée un nouveau réplica ; les champs de nom mettent à jour le service sur place. Rien n'est détruit. Gotify migre ses propres tables lors du premier démarrage de la nouvelle version.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/gotify:<your tag> (or an @sha256 digest of it)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect <your tag>

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Gotify répond toujours à `curl -s "$SERVICE_URL/health"` par `"database":"green"`, et le message que vous avez envoyé dans la tâche 2 est toujours répertorié par `curl -s -u "admin:$ADMIN_PASS" "$SERVICE_URL/message?limit=1"` — il réside dans Cloud SQL, et non dans le réplica. `curl -s "$SERVICE_URL/version"` indique la version de Gotify que contient l'image en cours d'exécution.

#### Pour aller plus loin {#explore-further-1}

- Définissez `application_version = "latest"` et ré-appliquez (apply) : le tag de l'image indique `latest` mais le build a utilisé 2.9.1, vous ne pouvez donc pas deviner ce qui s'exécute d'après le tag. Interrogez Gotify (`/version`) ou lisez le **digest** (condensé) de l'image depuis le réplica (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'émet aucun avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; une modification crée un service, une base de données et des secrets flambant neufs — un Gotify vide doté d'un nouveau mot de passe administrateur — et laisse les anciens orphelins ou les détruit.
- Gotify ne prend pas en charge les rétrogradations (downgrades) de son schéma ; effectuez une sauvegarde (Lab 7) avant de déplacer `application_version` dans un sens ou dans l'autre.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

Restaurez `application_display_name = "Gotify"` ainsi que la description par défaut. Laissez `application_version` à sa valeur épinglée, ou remettez-la à `"latest"` (un autre build, basé sur 2.9.1) s'il s'agit de la version de départ.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Gotify, comprendre pourquoi il exécute exactement une instance toujours active (always-on),
> contrôler la manière dont son image est construite, et déployer en toute sécurité avec la répartition du trafic.

**Vous allez :** augmenter le CPU et la mémoire · lire les valeurs par défaut de l'instance toujours active et ce qu'elles apportent · surcharger un argument de build · étiqueter et répartir le trafic entre réplicas · voir quels champs d'exécution sont actifs.
**Durée :** 30–40 min · **Coût :** la référence de base facture déjà une instance toujours allouée 24h/24 ; doubler le CPU et la mémoire double approximativement ce coût · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Gotify. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. Utilisez 'custom' (par défaut) pour construire une image wrapper via Cloud Build avec mappage automatique des variables d'environnement DB_*, ou 'prebuilt' pour déployer directement l'image officielle de Gotify (nécessite une configuration manuelle de la base de données). |
| `container_image` | `"ghcr.io/gotify/server"` | Oui | URI complet de l'image de conteneur à déployer. Utilise par défaut l'image officielle de Gotify provenant de GitHub Container Registry. À surcharger pour utiliser une image personnalisée ou une copie mise en miroir (par ex., « us-docker.pkg.dev/my-project/my-repo/gotify:latest »). |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source vaut 'custom'. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de GitHub Container Registry en production. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, « 1000m », « 2000m »). |
| `memory_limit` | `"512Mi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. (p. ex., '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `1` | Oui | Nombre minimal d'instances de conteneur Cloud Run. Définissez sur 0 pour activer la mise à l'échelle à zéro (scale-to-zero). Plage valide : 0–1000. |
| `max_instance_count` | `1` | Yes | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Plage valide : 1–1000. |
| `container_port` | `80` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Gotify utilise par défaut le port 80. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 standard ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et une mise en réseau améliorée. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes que Cloud Run autorise pour une seule requête. Plage valide : 0–3600. (p. ex., 300) |
| `cpu_always_allocated` | `true` | Oui | Lorsque cette valeur est définie sur true (valeur par défaut du module), le conteneur Cloud Run se voit allouer du CPU à tout moment. Gotify maintient des flux WebSocket de longue durée ouverts pour envoyer des messages aux clients connectés en temps réel et utilise un bus de messages interne au processus, de sorte que le CPU ne doit pas être bridé entre les requêtes. Pour réduire les coûts d'une instance à faible trafic, vous pouvez basculer ce paramètre à false, en acceptant que la diffusion de flux en temps réel soit mise en pause lorsque l'instance est inactive. |
| `enable_cloudsql_volume` | `true` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run en tant que volume exposant un socket de domaine Unix pour les connexions par socket à Cloud SQL. Le point d'entrée résout automatiquement les chemins de socket vers localhost en TCP. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. (p. ex., '/cloudsql') |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les réplicas Cloud Run pour les déploiements canary ou blue-green. La somme de toutes les entrées doit être exactement égale à 100. Laissez vide pour envoyer tout le trafic vers le dernier réplica. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Cloud Run. |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run. |

**Ce que signifient les valeurs par défaut spécifiques à Gotify.**

- **Une instance toujours active (always-on).** `min_instance_count = 1`, `max_instance_count = 1` et `cpu_always_allocated = true`. Gotify pousse les messages vers les clients connectés via des flux WebSocket de longue durée par l'intermédiaire d'un bus de messages interne au processus (description propre à la variable), de sorte qu'une instance qui passe à l'échelle à zéro ne dispose d'aucun flux sur lequel pousser les messages, et un CPU bridé entre les requêtes retarde la livraison. La limite de 1 maintient également un écrivain unique sur le partage NFS (description de `enable_nfs`). Une seconde instance maintiendrait ses propres flux : un message publié sur une instance n'est pas censé atteindre un client connecté à l'autre. Cette conséquence est déduite de la description et n'a **pas** été mesurée.
- **`timeout_seconds` limite chaque flux WebSocket.** Cloud Run met fin à une requête — y compris un WebSocket ouvert — lorsqu'elle atteint le délai d'inactivité (timeout, 300 secondes par défaut), de sorte que les clients se reconnectent à cette fréquence. Augmentez cette valeur (jusqu'à 3600) si vos clients se reconnectent trop souvent.
- **`container_image_source`.** `custom` (la valeur par défaut) build l'image du wrapper dont l'entrypoint
  configure Gotify pour Cloud SQL. `prebuilt` déploie `container_image` tel quel, **sans cet
  entrypoint** : Gotify se replie alors sur sa propre base de données par défaut (SQLite sous `data/`, selon
  la référence de configuration de Gotify), qui sur ce module se trouve sur le partage NFS au lieu de la
  base de données Cloud SQL provisionnée par le module — conservez `custom`.
- **`container_build_config`** (spécifique au module). La configuration de Gotify fournit le build
  (`Dockerfile`, contexte `.`, argument de build `GOTIFY_VERSION`). Les champs non vides que vous définissez ici
  remplacent ceux-ci, et `build_args` que vous définissez s'ajoutent par-dessus, de sorte que
  `build_args = { GOTIFY_VERSION = "<tag>" }` remplace la version à partir de laquelle l'image est buildée
  sans modifier `application_version`. `APP_VERSION` est toujours défini par le socle.
  Définir `enabled = false` désactive le build personnalisé.
- `enable_image_mirroring` copie une image externe dans Artifact Registry ; cela importe pour le
  chemin `prebuilt`. `enable_cloudsql_volume` doit rester `true` : la chaîne de connexion de Gotify utilise le
  répertoire de sockets dans `DB_HOST` (l'affirmation de sa description selon laquelle l'entrypoint « résout les chemins de sockets en TCP localhost » ne correspond pas à ce que fait l'entrypoint).

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU
memory_limit         = "1Gi"     # double the 512Mi default (gen2's floor is 512Mi)
timeout_seconds      = 900       # streams reconnect every 15 min instead of every 5
container_build_config = {
  enabled    = true
  build_args = { GOTIFY_VERSION = "2.9.1" }   # explicit, same release the default resolves to
}
service_labels       = { tier = "notifications" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 1Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (toujours alloué), `timeoutSeconds: 900`, plus votre label et
votre annotation. Confirmez ensuite qu'une instance reste chaude : attendez 20 minutes sans trafic et chronométrez une requête —
elle devrait répondre en bien moins d'une seconde au lieu de subir un démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"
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
- **Processeur basé sur les requêtes avec une instance chaude.** Définissez `cpu_always_allocated = false` mais conservez
  `min_instance_count = 1` : l'instance reste active et moins chère, mais le processeur est bridé en dehors des
  requêtes. Laissez l'interface web ouverte, publiez un message (tâche 2, étape 4) et observez la rapidité avec laquelle
  il apparaît. La description du module indique que la livraison en temps réel est suspendue lorsque l'instance est inactive ;
  le délai exact n'a pas été mesuré.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour voir la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester 80 — l'entrypoint définit `GOTIFY_SERVER_PORT = 80`, un port différent
  laisserait donc la sonde de démarrage se heurter à un port fermé.
- `execution_environment = "gen1"` est refusé au moment du plan lorsque NFS est activé.
- `min_instance_count = 0` rend Gotify inaccessible pour les flux en direct lorsqu'il est en veille et supprime
  le test de disponibilité (lab 14) ; maintenez-le à 1 pour un serveur de notifications.
- N'augmentez pas `max_instance_count` au-delà de 1 : le module est conçu autour d'une seule instance
  (ci-dessus), et Redis n'aide pas — Gotify ne l'utilise pas (lab 16).

#### Rétablir {#revert-2}

```hcl
cpu_limit              = "1000m"
memory_limit           = "512Mi"
cpu_always_allocated   = true
min_instance_count     = 1
max_instance_count     = 1
timeout_seconds        = 300
container_build_config = { enabled = true }
traffic_split          = []
service_labels         = {}
service_annotations    = {}
```

Le retour arrière crée une révision supplémentaire. L'instance toujours active (always-on) de la référence continue d'être facturée ; c'est le comportement
par défaut du module pour un serveur de notifications.


---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent accéder à l'URL `run.app` de Gotify, exiger une
> connexion Google avant que quiconque n'affiche la page de connexion de Gotify, et accorder un rôle supplémentaire au compte d'exécution.

**Vous allez :** restreindre le trafic entrant (ingress) et observer l'erreur 404 distincte · choisir un mode de trafic sortant (egress) · lire (ou
appliquer) l'IAP et voir les garde-fous au moment du plan (plan-time) · ajouter un rôle avec `additional_cloudrun_sa_roles`.
**Durée :** 15 min (entrées/sorties) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration
externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans
la console Cloud (API et services → Écran de consentement OAuth) — gcloud ne peut plus en créer sur les nouveaux
projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic sont autorisées à atteindre le service Cloud Run. (p. ex., 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Contrôle quel trafic sortant est acheminé via le réseau VPC. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Gotify. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |
| `additional_cloudrun_sa_roles` | `[]` | Yes | Rôles IAM supplémentaires à accorder au compte de service Cloud Run en plus de l'ensemble standard. |

**`additional_cloudrun_sa_roles`** (spécifique au module) ajoute des rôles IAM au niveau du projet au
compte de service sous lequel le service s'exécute — le compte partagé entre tenants `cloudrun-sa-…`, ou le compte
dédié du lab 2. Gotify ne nécessite aucun rôle supplémentaire ; ne l'utilisez que lorsque vous ajoutez un élément qui appelle une
API Google. L'attribution est **à création unique (create-only)** : supprimer un rôle de la liste ultérieurement, ou supprimer le
déploiement, ne le révoque **pas** d'un compte partagé, car d'autres applications peuvent en dépendre.

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'ingress (aucune configuration externe requise) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place (in-place), environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite à nouveau `ingress_settings = "all"` et confirmez que `/health` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à la page de connexion de Gotify.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : activer l'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Gotify accessible par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` fait passer les appels sortants de Gotify (les plugins qui effectuent des appels sortants,
  par exemple) par Cloud NAT. Vérifiez que le service renvoie toujours 200.
- **Un rôle supplémentaire.** Définissez `additional_cloudrun_sa_roles = ["roles/monitoring.viewer"]`, appliquez, et
  lisez le résultat :
  `gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" --filter="bindings.role=roles/monitoring.viewer" --format="value(bindings.members)"`
  liste le compte du service. Supprimez le rôle de la liste et appliquez à nouveau : la liaison persiste
  (à création unique, voir ci-dessus) — supprimez-la vous-même avec `gcloud projects remove-iam-policy-binding`.

#### Points de vigilance {#watch-out-for-3}

- Les trois codes 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne ;
  page `Error 404 (Not Found)!!1` de Google = permission d'invoqueur manquante ; code 404 propre à Gotify =
  mauvais chemin.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- L'IAP ajoute une étape de connexion en amont de Gotify ; Gotify exige toujours sa propre authentification en aval.
- **L'IAP perturbe les clients API.** Les applications publiant avec un jeton d'application et le client Android
  ne peuvent pas finaliser une connexion Google ; par conséquent, avec l'IAP activé, elles obtiennent également une erreur 403. N'utilisez l'IAP que pour une instance Gotify
  qui est consultée dans un navigateur par des membres de votre organisation.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
additional_cloudrun_sa_roles = []
```

Désactiver l'IAP restaure la liaison d'invoqueur public. Tout rôle que vous avez ajouté via
`additional_cloudrun_sa_roles` reste sur le compte jusqu'à ce que vous le supprimiez manuellement.

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration Gotify non sensible (par ex. &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Yes | Références de secret Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (par ex. &#123; APP_SECRET = "gotify-app-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |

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
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.
- Configurez Gotify lui-même via les variables `GOTIFY_*`, par exemple
  `environment_variables = { GOTIFY_REGISTRATION = "false" }`. Ne définissez pas
  `GOTIFY_DATABASE_DIALECT`, `GOTIFY_DATABASE_CONNECTION` ni `GOTIFY_SERVER_PORT` : le point d'entrée
  les écrase au démarrage. `GOTIFY_DEFAULTUSER_NAME` n'est pris en compte que sur une base de données vide.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de base de données, en lancer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le calendrier de sauvegarde et la rétention · exécuter une sauvegarde à la demande et retrouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron définissant le moment où s'exécute le job de sauvegarde automatisée de la base de données. Laissez vide pour désactiver les sauvegardes planifiées. (par ex., '0 2 * * *' pour tous les jours à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **No** | Système source à partir duquel le fichier de sauvegarde est récupéré. Utilisez 'gcs' ou 'gdrive'. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_file` | `"backup.sql"` | **No** | Nom du fichier de sauvegarde à importer. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. (par ex., 'sql', 'gz', 'tar', 'auto') |

**Ce que couvre une sauvegarde, et ce que lit une restauration.** Le job d'export dump la
**base de données** Gotify (utilisateurs, applications, clients et messages). Les images d'application importées résident sur le partage NFS (`/app/data`, lab 11), et non dans la base de données. Sur ce module, `backup_file` se trouve dans le formulaire et correspond à ce que lit l'import : un **nom de fichier simple** à l'intérieur de `gs://gcs-$SERVICE-backups/`. Contrairement à l'application d'exemple du socle, la configuration de Gotify ne fournit aucun dump d'exemple ; par conséquent, le bucket ne contient rien sous le nom par défaut `backup.sql` tant que vous ne l'y avez pas placé.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Met à jour le job Cloud Scheduler et le paramètre de rétention du job de sauvegarde (~2 min).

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

Attendez-vous au nouveau planning, à une règle de cycle de vie unique qui supprime uniquement `unfinished-backups/` après 2 jours (les 21 jours sont appliqués par le job de sauvegarde : dès sa prochaine exécution, il supprime les archives dans `backups/` plus anciennes que cette durée et conserve les trois plus récentes), ainsi qu'à un nouveau fichier de dump dans le bucket de sauvegardes après l'export.

#### Pour aller plus loin {#explore-further-5}

- Déclencher le chemin planifié au lieu du job : `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restauration (lu depuis le code, non exécuté sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Par conséquent, effectuez un deuxième déploiement avec d'autres `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`. Les utilisateurs restaurés remplacent les utilisateurs actuels, si bien que le mot de passe `admin` redevient celui présent dans le dump, et non la valeur stockée dans Secret Manager.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non un URI. Un nom qui ne se trouve pas dans le bucket de sauvegardes donne lieu à un job d'import sans aucun fichier à lire.
- Une base de données restaurée continue de référencer les images d'application par leur nom de fichier ; veillez à copier également les fichiers correspondants sur le partage NFS, sous peine de voir des images cassées dans l'interface utilisateur.

#### Rétablir {#revert-5}

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ce qu'il fait et ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses dépendances associées · observer une vérification au moment du plan sur les bascules Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build lors d'un push · *(externe)* promouvoir une release à travers dev → staging → prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** nul (les environnements Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé vers le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline managé Google Cloud Deploy. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `cicd_enable_cloud_deploy` | `false` | Yes | Détermine si le déclencheur CI/CD Cloud Build crée des versions Google Cloud Deploy (true) ou met directement à jour le service Cloud Run (false). |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

```hcl
enable_binary_authorization = true
```

Ce module ne transmet pas `binauthz_evaluation_mode` (il s'agit ici d'une variable de câblage de la plateforme,
marquée comme *Non référencée* dans l'Annexe), de sorte que le mode par défaut du socle, `ALWAYS_ALLOW`, est celui
utilisé lorsque le module crée la stratégie.

**`cicd_enable_cloud_deploy`** (spécifique au module) détermine ce que fait le déclencheur CI/CD une fois
que `enable_cloud_deploy` est activé : `true` crée des releases Cloud Deploy, tandis que `false` (valeur par défaut de ce module)
continue de mettre à jour directement le service Cloud Run. Cela n'a aucun effet à moins que
`enable_cicd_trigger` et `enable_cloud_deploy` ne soient tous les deux activés.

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
- Chaque étape (stage) Cloud Deploy est une instance Gotify distincte dotée de sa propre base de données. Elle crée donc son propre utilisateur `admin` à partir du même secret de mot de passe administrateur ; les messages et les jetons ne traversent pas les étapes.
- Un build CI/CD utilise le Dockerfile de **votre** dépôt. S'il ne reproduit pas le point d'entrée de Gotify, l'image construite ne se connectera pas à Cloud SQL (voir `container_image_source` dans le lab 4).
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de l'application dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont s'exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket contenant vos fichiers `.sql`. La configuration par défaut de Gotify ne créant aucun bucket d'application, l'étape 1 en crée un pour le lab.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. Utilisé uniquement lorsque enable_custom_sql_scripts est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume Cloud Run utilisé pour le montage NFS. (par ex., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour en découvrir une automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est recherché ou créé par la plateforme. |

**Les trois paramètres NFS de ce groupe** permettent de choisir le serveur NFS monté à l'emplacement `nfs_mount_path`
(lab 11). `nfs_instance_name` cible une VM NFS existante par son nom au lieu de recourir à la découverte automatique ;
`nfs_instance_base_name` est le nom de base de la VM créée par ce déploiement lorsqu'aucune n'est trouvée
(mode autonome uniquement) ; `nfs_volume_name` est le nom du volume sur la révision Cloud Run.
Laissez ces trois paramètres sur leurs valeurs par défaut avec un socle `Services_GCP`, qui fournit le serveur.
Vous pouvez les relire avec :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -B2 -A4 "nfs:"    # volume name nfs-data-volume, server = the NFS VM's IP
```

#### Étape 1 — Configurer {#step-1--configure-7}

Préparez deux scripts où le second dépend du premier, de sorte qu'un ordre incorrect échouerait de manière explicite.
Ils utilisent leur propre table et ne modifient pas les tables de Gotify :

```bash
gcloud storage buckets create "gs://$PROJECT-gotify-lab-sql" --project="$PROJECT" --location="$REGION"
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$PROJECT-gotify-lab-sql/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-project-id>-gotify-lab-sql"   # the bucket created above
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job (~2 à 3 min).

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Attendez-vous à `Found 2 SQL script(s)`, puis `01-create.sql` → `CREATE TABLE` avant `02-insert.sql` → `INSERT 0 1`, et aucun `relation does not exist`.

#### Pour aller plus loin {#explore-further-7}

- Ajoutez `03-grant.sql` avec `CREATE EXTENSION IF NOT EXISTS pg_trgm;` et relancez avec `use_root = false`, puis `true`, pour voir quelles instructions nécessitent l'utilisateur root.
- Si le job ne parvient pas à lire le bucket, c'est que vous vous exécutez sous un compte dédié (lab 2), qui n'a accès qu'aux buckets propres à l'application ; accordez-lui `roles/storage.objectViewer` sur le bucket du lab.
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin ; faites un apply. Supprimez le bucket du lab : `gcloud storage rm -r "gs://$PROJECT-gotify-lab-sql"`. La table `lab_order` reste dans la base de données ; Gotify l'ignore.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Gotify derrière un équilibreur de charge HTTPS global doté d'un pare-feu d'application Web (WAF),
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (ce qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder à
Gotify sur un nom d'hôte automatique `nip.io` · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (l'approvisionnement du certificat prend le plus de temps) · **Coût :** oui — une règle de
transfert globale, une IP statique et une stratégie Cloud Armor sont facturées tant qu'elles existent · **Prérequis /
configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Uniquement utilisé lorsque enable_cloud_armor est à true. (ex. : ['analytics.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définir à 0 pour désactiver la suppression basée sur l'âge. (ex. : 30)  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |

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

# Gotify through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `gotify.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["gotify.<your-domain>"]`. Surveillez le certificat à l'aide de
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit à l'état `ACTIVE`.
- Le HTTP sur le port 80 redirige vers le HTTPS tout en préservant l'hôte : `curl -sI "http://$LB_HOST/health" | grep -i location`.
- Vérifiez le comportement du CDN avec `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` sur les requêtes
  répétées. Les réponses de l'API de Gotify et le flux WebSocket sont par utilisateur et ne doivent pas être mis en cache ; seuls les éléments d'interface statiques en profitent.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, l'URL `run.app` est fermée : pointez plutôt l'interface web, le client Android et toutes les applications publiant des messages vers le nom d'hôte de l'équilibreur de charge. Les flux WebSocket passant par l'équilibreur de charge n'ont pas été testés sur ce module.
- Le bannissement basé sur le débit de Cloud Armor s'applique également aux appelants de l'API ; une application publiant de nombreux messages depuis une seule adresse peut être limitée.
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

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse, et prouver que les images d'application importées par Gotify se trouvent sur le partage NFS plutôt que sur le disque du conteneur.

**Vous allez :** ajouter un bucket et le monter avec GCS Fuse · confirmer ce qui est monté à `/app/data` ·
effectuer une séquence écriture-redémarrage-lecture avec une image d'application.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK
créent un trousseau de clés KMS et des clés ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **No** | Liste des buckets GCS à provisionner en même temps que le déploiement Gotify. Gotify ne requiert pas de stockage de fichiers ; conservez la valeur par défaut sauf si vous avez besoin de buckets supplémentaires. |
| `enable_nfs` | `true` | **No** | Monte le volume NFS partagé sur nfs_mount_path (/app/data). Doit rester à TRUE sur Cloud Run, qui ne dispose d'aucun périphérique de bloc : les images d'application et les plugins importés par Gotify résident sinon sur la couche éphémère et disparaissent à chaque nouvelle révision ou démarrage à froid. Confirmé en conditions réelles le 12-09-2026 : une image d'application importée via POST /application/1/image a atterri dans /app/data/images/&lt;name>.png et df a rapporté ce chemin comme 'overlay' sur '/' -- le système de fichiers éphémère du conteneur. Après le remplacement du pod, la ligne d'application Postgres portait toujours image=image/&lt;name>.png tandis qu'un GET sur cette URL renvoyait 404 et /app/data/images était VIDE. La base de conserve la référence et le blob a disparu, de sorte que l'interface affiche une IMAGE CASSÉE plutôt qu'une erreur à chaque redémarrage. Sans risque ici car min_instance_count et max_instance_count sont tous deux à 1, ce qui garantit un rédacteur unique. |
| `nfs_mount_path` | `"/app/data"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Doit être /app/data : il s'agit du répertoire de données de Gotify, qui héberge les images d'application et les plugins importés. L'ancien choix générique par défaut '/mnt/nfs' est un chemin sur lequel Gotify n'écrit jamais. Confirmé en conditions réelles le 12-09-2026 : une image d'application importée via POST /application/1/image a atterri dans /app/data/images/&lt;name>.png et df a rapporté ce chemin comme 'overlay' sur '/' -- le système de fichiers éphémère du conteneur. Après le remplacement du pod, la ligne d'application Postgres portait toujours image=image/&lt;name>.png tandis qu'un GET sur cette URL renvoyait 404 et /app/data/images était VIDE. La base de données conserve la référence et le blob a disparu, de sorte que l'interface affiche une IMAGE CASSÉE plutôt qu'une erreur à chaque redémarrage. |
| `gcs_volumes` | `[]` | **No** | Liste de buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque cette valeur est à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Lorsque cette valeur est à true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |

**Où Gotify conserve les fichiers.** Gotify écrit les images d'application importées dans
`/app/data/images` (son répertoire de données situé sous le répertoire de travail de l'image `/app`). Le
cycle du 12-09-2026 a mesuré ce chemin sur le disque éphémère du conteneur avant le correctif, la
base de données faisant toujours référence à l'image après un redémarrage alors que le fichier avait disparu. Le correctif monte le
partage NFS exactement à cet endroit (`nfs_mount_path = "/app/data"`, `enable_nfs = true`) ; Cloud Run ne disposant d'aucun
périphérique de bloc, le NFS constitue la seule option durable. Gotify ne conserve rien d'autre sur disque : sa base de
données est Cloud SQL. Le module ne crée aucun bucket d'application (`storage_buckets = []`) car Gotify
n'en utilise pas.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

Gotify ne lit pas `/mnt/gcs-media` ; le montage montre comment le socle associe un bucket.

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /app/data, and /cloudsql
```

**Séquence écriture-redémarrage-lecture avec une image d'application.** Importez un petit PNG comme icône de
l'application `lab-app` que vous avez créée dans la tâche 2, puis forcez une nouvelle révision et relisez-la :

```bash
APP_ID=$(curl -s -u "admin:$ADMIN_PASS" "$SERVICE_URL/application" \
  | python3 -c "import json,sys; print([a['id'] for a in json.load(sys.stdin) if a['name']=='lab-app'][0])")
curl -s -u "admin:$ADMIN_PASS" -F "file=@icon.png" "$SERVICE_URL/application/$APP_ID/image"
IMG=$(curl -s -u "admin:$ADMIN_PASS" "$SERVICE_URL/application" \
  | python3 -c "import json,sys; print([a['image'] for a in json.load(sys.stdin) if a['name']=='lab-app'][0])")
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/$IMG"     # 200 before

gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/$IMG"     # 200 after: the file is on NFS
```

Une erreur 404 après la nouvelle révision, alors que l'application liste toujours l'image, correspond exactement au défaut
que le montage NFS corrige. Cette relecture a été validée lors du remplacement d'un pod sur la variante GKE ; sur
cette variante Cloud Run, le cycle a confirmé le montage sans répéter la relecture, il s'agit donc
de l'étape qui le ferait. (L'étape **Update** suivante supprime à nouveau la variable `LAB_RESTART` ; cela
est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.
- Plugins : Gotify charge également les plugins depuis son répertoire de données, de sorte que les fichiers de plugin placés sur le partage survivent eux aussi aux révisions. Aucun plugin n'a été testé sur ce module.

#### Points de vigilance {#watch-out-for-9}

- **Ne désactivez pas `enable_nfs` et ne déplacez pas `nfs_mount_path` hors de `/app/data`.** Le service
  reste sain et les importations réussissent toujours, mais chaque image disparaît lors de la révision ou du
  redémarrage suivant alors que la base de données continue d'y pointer — l'interface affiche des images cassées et non une erreur.
- Ne montez pas un volume GCS Fuse sur `/app/data` à la place de NFS : conservez le répertoire de données de Gotify sur
  le partage fourni par le module.
- Le partage ne présente aucun risque car il y a exactement un rédacteur (`max_instance_count = 1`, Lab 4).
- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et retire son montage ; le partage NFS sur `/app/data` reste
intact.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver et utiliser l'identité de base de données de l'application, l'exposer sous les noms attendus par une application et faire pivoter son mot de passe automatiquement sans perturber l'application.

**Vous allez :** identifier quelles variables désignent réellement la base de données · ajouter des alias de variables d'environnement et les comparer avec `DB_HOST` · découvrir comment l'instance Cloud SQL est choisie · activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Moteur de base de données Cloud SQL à provisionner. Gotify requiert PostgreSQL. (ex. 'POSTGRES_15') |
| `application_database_name` | `"gotify"` | Yes | Nom de la base de données à créer au sein de l'instance Cloud SQL (par exemple, « gotify »). REMARQUE : cette valeur ne sert PAS à nommer la base de données. Les deux modules socle déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"gotify"` | Yes | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application Gotify (par exemple, « gotify »). REMARQUE : cette valeur ne sert PAS à nommer l'utilisateur de base de données. Les deux modules socle déduisent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer le service Cloud Run (ex. 90). |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucun instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité (ex. 'app-sql'). |
| `db_password_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données aux côtés de la variable standard DB_PASSWORD. Laissez vide pour n'utiliser que DB_PASSWORD. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données aux côtés de la variable standard DB_HOST. Laissez vide pour n'utiliser que DB_HOST. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données aux côtés de la variable standard DB_USER. Laissez vide pour n'utiliser que DB_USER. |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données aux côtés de la variable standard DB_NAME. Laissez vide pour n'utiliser que DB_NAME. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données aux côtés de la variable standard DB_PORT. Laissez vide pour n'utiliser que DB_PORT. |
| `service_url_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'URL du service Cloud Run aux côtés du CLOUDRUN_SERVICE_URL standard. Laissez vide pour n'utiliser que CLOUDRUN_SERVICE_URL. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application apporte sa propre liste d'extensions de base de données. |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation de plugins MySQL. Non applicable à Gotify (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application intègre sa propre liste de plugins de base de données. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer. Non applicable à Gotify (PostgreSQL uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application intègre sa propre liste de plugins de base de données. |

**Ce que font les paramètres spécifiques au module dans ce groupe.**

- `sql_instance_name` cible une instance Cloud SQL existante par son nom au lieu de découvrir celle
  de `Services_GCP` ; `sql_instance_base_name` est le nom de base d'une instance que ce déploiement
  crée lorsqu'aucune n'est trouvée (mode autonome uniquement). Laissez ces deux paramètres sur leurs valeurs par défaut dans un
  socle.
- `enable_postgres_extensions` avec `postgres_extensions` installe des extensions dans la base de données
  Gotify après sa création. Gotify n'en a pas besoin.
- `enable_mysql_plugins` et `mysql_plugins` s'appliquent uniquement à une base de données MySQL ; Gotify s'exécute sur
  PostgreSQL, ne les activez donc pas.
- Gotify lui-même ne lit aucun des alias `*_env_var_name` : son point d'entrée construit la connexion
  à partir de `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` et `DB_NAME`. Les alias ne font qu'ajouter des noms.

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

**Update**. Ajoute les alias (nouvelle révision), le job de rotation, le service de répartition (dispatcher), le déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_|APP_PUBLIC_URL"
```

Attendez-vous à `DB_HOST = /cloudsql/<project>:<region>:<instance>` mais à `MYAPP_DB_HOST = <private IP>` (égal à `DB_IP`). **Ils sont en désaccord exprès** : une application reliée à l'alias se connecte en TCP à l'IP privée et a besoin de `sslmode=require` ; celle qui lit `DB_HOST` utilise le socket. Gotify lit `DB_HOST`, il reste donc sur le socket avec `sslmode=disable`. `MYAPP_DB_PASSWORD` est une référence de secret.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s "$SERVICE_URL/health"
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===`, une nouvelle version `ENABLED` avec la précédente `DISABLED` (conservée pour le retour arrière), et `/health` signalant toujours `"database":"green"`. Les instances lisent le mot de passe au démarrage, donc pour prouver qu'une instance *fraîche* utilise le nouveau mot de passe, forcez-en un : appliquez une **Update** avec une modification bénigne (par exemple, `environment_variables = { ROTATION_CHECK = "1" }`) et appelez à nouveau `/health`. La rotation ne modifie que le mot de passe de la **base de données** ; le mot de passe `admin` de Gotify n'est pas affecté.

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `application_database_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`, avec `SQL_INSTANCE` le nom de l'instance provenant de `DB_HOST`) et `DB_NAME` reste inchangé. Un bloc de validation sur une variable ne prouve pas qu'un élément la consomme.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve l'ancien mot de passe. Pour corriger ce problème, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type` sur un déploiement en cours d'exécution.** Le formulaire l'autorise, mais le point d'entrée de Gotify utilise toujours PostgreSQL (`GOTIFY_DATABASE_DIALECT = postgres`), de sorte qu'une base de données MySQL ou `NONE` empêche Gotify de démarrer. Passer d'une version de PostgreSQL à une autre pointe le service vers une autre instance et une base de données vide.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à une défaillance TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Remettez les six champs `*_env_var_name` sur `""` et `enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret. Remettez `application_database_name` à `"gotify"` si vous l'avez modifié (il est inerte dans les deux cas).

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter du travail à côté du service principal — un job planifié et un service Cloud Run connexe —, prouver comment le service connexe peut être joint, et voir quel job intégré s'exécute à côté du vôtre.

**Vous allez :** ajouter un job déclenché par Cloud Scheduler · déployer un service connexe et voir son URL injectée · prouver que le service connexe est joignable depuis l'intérieur du VPC · lire le job `db-init` par défaut qui s'exécute à côté du vôtre.
**Durée :** 30 à 40 min · **Coût :** faible (un service supplémentaire, passage à zéro) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement pour initialiser l'application. Gotify initialise son schéma automatiquement au démarrage ; cette liste est utilisée pour le job db-init qui pré-crée la base de données et l'utilisateur. |
| `cron_jobs` | `[]` | Yes | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Yes | Liste de services Cloud Run supplémentaires déployés aux côtés de l'application principale. |

**Vos propres jobs s'exécutent à côté de celui intégré.** La configuration de Gotify comporte un seul job, `db-init` : image `postgres:15-alpine`, script
`create-db-and-user.sh`, qui crée le rôle ainsi que la base de données et lui en accorde les droits (Gotify
crée ensuite ses propres tables au premier démarrage). Les jobs que vous listez s'exécutent en parallèle ; seul un job nommé `db-init` le remplace. Lisez le job actuel :

```bash
gcloud run jobs describe "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.template.spec.containers[0].image)"   # expect postgres:15-alpine
```

Le cron job et le service associé ci-dessous ne touchent pas à `initialization_jobs`.

Le sidecar de la révision principale (`additional_containers`) du lab socle n'est **pas** disponible dans
ce module : la variable est déclarée mais n'est pas transmise (Annexe), de sorte que sa modification ne change rien.

#### Étape 1 — Configurer {#step-1--configure-11}

Récupérez d'abord la forme de la future URL du service secondaire : c'est `https://$SERVICE-api-$PROJECT_NUMBER.$REGION.run.app`. Affichez-la et collez-la dans le job cron ci-dessous :

```bash
echo "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"
```

```hcl
additional_services = [{
  name  = "api"                 # becomes service $SERVICE-api, URL injected as API_URL
  image = "nginx:alpine"
  port  = 80
}]

cron_jobs = [{
  name     = "sibling-probe"    # job $SERVICE-sibling-probe, trigger $SERVICE-sibling-probe-trigger
  schedule = "0 3 * * *"        # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  # %%{ escapes HCL's template syntax; curl receives %{http_code}
  args     = ["curl -sS -o /dev/null -w 'SIBLING_HTTP=%%{http_code}\\n' --max-time 30 <sibling-url-from-above> || echo SIBLING_UNREACHABLE"]
}]

vpc_egress_setting = "ALL_TRAFFIC"   # Group 15 — REQUIRED for the internal-only sibling to be reachable (see Watch out for)
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Crée le service associé, le cron job et son déclencheur Cloud Scheduler, ainsi qu'une nouvelle révision du service principal avec l'URL du service associé (~4–6 min).

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The sibling service exists with internal-only ingress
gcloud run services describe "$SERVICE-api" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "ingress"

# Its URL was injected into the main container
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers)" | grep -A1 API_URL

# Scheduler trigger and job
gcloud scheduler jobs describe "$SERVICE-sibling-probe-trigger" --project="$PROJECT" --location="$REGION" \
  --format="value(schedule,state)"                    # expect 0 3 * * *   ENABLED

# Run the job now and read its result
gcloud run jobs execute "$SERVICE-sibling-probe" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-sibling-probe\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"     # expect SIBLING_HTTP=200
```

Depuis votre station de travail, le service secondaire n'est **pas** joignable — il est réservé à un usage interne : `curl -s -o /dev/null -w "%{http_code}\n" "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"` renvoie 404.

#### Pour aller plus loin {#explore-further-11}

- Définissez `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` (la valeur par défaut), faites un nouvel apply et relancez le job : il affiche désormais `SIBLING_HTTP=404`. L'URL injectée est le nom d'hôte `run.app` public du service secondaire ; par conséquent, avec l'acheminement (egress) vers des plages privées, l'appel n'entre jamais dans le VPC et le service secondaire interne le rejette.
- Définissez `paused = true` sur le job cron et confirmez que l'état du planificateur devient `PAUSED` tandis que le job reste exécutable manuellement.

#### Points de vigilance {#watch-out-for-11}

- Les init jobs s'exécutent pendant l'apply, avant la mise à jour du service ; les cron jobs définis ici s'exécutent selon un planning et ne bloquent jamais l'apply.
- `additional_services` héritent de `cpu_always_allocated`, qui correspond à `true` sur ce module, et nécessitent donc au moins 1000m/512Mi (les valeurs par défaut).
- Dans les chaînes HCL, `%{` initie une directive de modèle — échappez-la sous la forme `%%{`.
- Un job planifié qui publie sur Gotify (par exemple un message de battement de cœur quotidien) nécessite un jeton d'application ; transmettez-le avec `secret_env_vars` plutôt qu'avec `args`.

#### Rétablir {#revert-11}

```hcl
additional_services = []
cron_jobs           = []
vpc_egress_setting  = "PRIVATE_RANGES_ONLY"
```

Le service associé, le job et le déclencheur sont supprimés, et la révision principale supprime l'URL du service associé.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** découvrir quels paramètres de sonde de Gotify sont actifs, configurer un test de disponibilité qui vous alerte
> par bip, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter et ajuster les sondes actives · créer un test de disponibilité sur `/health` ·
ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité) · **Prérequis :** le `min_instance_count = 1`
de la configuration de base (un test de disponibilité n'est créé que pour un service qui ne passe pas à zéro), et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Cloud Run. Gotify expose /health pour les vérifications d'état de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration de la sonde de vivacité de Cloud Run. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Cloud Run transmise à Gotify_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run transmise à Gotify_Common. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** Il existe quatre variables de sonde. `startup_probe` et
`liveness_probe` sont intégrées dans la configuration de Gotify et deviennent les sondes de la révision — toutes deux de type HTTP sur
`/health` par défaut. `startup_probe_config` et `health_check_config` sont également transmises, mais le socle récupère les sondes depuis la configuration de Gotify, de sorte que la modification de ces deux dernières ne change rien.
La session du 2026-09-12 a classé ceci comme un piège de configuration plutôt que comme un défaut : les quatre ont pour valeur par défaut
`/health`, qui renvoie un code 200 littéral. (Sur la variante GKE, les rôles sont inversés —
`health_check_config` y est celle qui est active.)

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4, already the default: a scale-to-zero service gets no uptime check
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "gotify-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/health` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge
si le Lab 10 est appliqué) ; une règle `$SERVICE-gotify-request-volume`. Dans la console,
**Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Conservez les sondes sur `/health` : elle n'est pas authentifiée et renvoie l'état de la base de données, tandis que la plupart des autres chemins de l'API Gotify nécessitent un jeton et répondent par une erreur 401 à une sonde.
- Lors du premier démarrage, Gotify crée ses tables avant d'écouter sur le réseau ; la sonde de démarrage par défaut autorise
environ cinq minutes (`failure_threshold = 30` × 10 s après un délai initial de 30 s).
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 15 — Accès et mise en réseau (Groupe 15) {#lab-15--access--networking-group-15}

> **Objectif :** contrôler qui peut accéder au service et comment il se connecte à l'extérieur, et lire correctement les erreurs 404 de Cloud Run.

**Vous allez :** restreindre l'ingress (trafic entrant) à l'interne et voir l'erreur 404 de l'ingress interne · acheminer tout l'egress (trafic sortant) par le VPC · épingler le réseau par son nom · identifier les trois types d'erreurs 404.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |

#### Étape 1 — Configurer {#step-1--configure-13}

Recherchez le réseau qu'utilise actuellement le service, puis épinglez-le explicitement et restreignez l'ingress :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -A3 network-interfaces
```

```hcl
ingress_settings   = "internal"                  # no direct internet access
vpc_egress_setting = "ALL_TRAFFIC"               # all outbound traffic through the VPC
network_name       = "<services-gcp-network>"    # the network shown above, e.g. vpc-network-<tenant-prefix>
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update** (Mise à jour). Met à jour l'ingress du service et crée une nouvelle révision pour le changement d'egress et de réseau (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "ingress|vpc-access-egress|network-interfaces" -A2
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 404
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"     # expect <title>404 Page not found</title>
```

Trois erreurs 404 différentes se présentent comme une « 404 sans logs de conteneur » — le titre permet de les différencier :

| Titre | Signification | Correctif |
|---|---|---|
| `404 Not Found` (la page de l'application) | Le chemin n'existe pas dans l'application | Utilisez un chemin existant |
| `Error 404 (Not Found)!!1` (page Google) | `run.invoker` manquant pour l'appelant, ou chemin géré par le front-end (`/healthz`) | Vérifier `gcloud run services get-iam-policy` ; éviter `/healthz` de l'extérieur |
| `404 Page not found` | L'ingress a rejeté la requête (interne uniquement) | Appeler depuis l'intérieur du VPC ou assouplir `ingress_settings` |

#### Pour aller plus loin {#explore-further-13}

- Avec le trafic entrant `internal`, ajoutez le job de sonde du Lab 13 pointant vers `$SERVICE_URL/health` : depuis l'intérieur du VPC avec un trafic sortant `ALL_TRAFFIC`, il obtient un code 200.
- Avec le trafic entrant `internal`, les applications extérieures à votre VPC ne peuvent plus publier de messages et les clients ne peuvent plus diffuser en flux continu — seuls les appelants situés à l'intérieur du VPC peuvent joindre Gotify.

#### Points de vigilance {#watch-out-for-13}

- `PRIVATE_RANGES_ONLY` envoie les appels vers des adresses *publiques* — y compris l'URL `run.app` d'un autre service — directement sur internet, en dehors du VPC. Les cibles internes uniquement les rejettent alors (lab 13).
- `ALL_TRAFFIC` modifie l'adresse IP sortante de l'application pour utiliser celle de Cloud NAT du VPC.
- Épingler `network_name` sur un réseau qui n'est pas celui de `Services_GCP` désactive la découverte de la base de données partagée et du serveur NFS, et le plan échoue si l'application en a besoin.

#### Rétablir {#revert-13}

```hcl
ingress_settings   = "all"
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
network_name       = ""
```

---

### Lab 16 — Cache Redis (Groupe 16) {#lab-16--redis-cache-group-16}

> **Objectif :** voir ce que les paramètres Redis injectent, et confirmer que Gotify ne les utilise pas.

**Vous allez :** lire les variables Redis injectées · confirmer qu'aucun élément de Gotify ne les lit.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active la configuration Redis pour l'application en injectant les variables d'environnement REDIS_HOST et REDIS_PORT dans le service Cloud Run. Gotify ne requiert pas Redis ; laissez cette valeur à false, sauf en cas d'intégration d'une instance Redis externe. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis injecté en tant que variable d'environnement REDIS_HOST. Utilisé uniquement lorsque enable_redis est à true (vrai). (par ex., '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Injecté en tant que `REDIS_PORT`. |

**Ces paramètres atteignent la révision mais pas Gotify.** Le wrapper transmet `enable_redis`,
`redis_host` et `redis_port` au socle, qui injecte `REDIS_HOST`, `REDIS_PORT` et
`REDIS_URL` lorsque `enable_redis` est activé. Gotify ne prend pas en charge Redis : son point d'entrée lit uniquement les
variables `DB_*`, et son bus de messages fonctionne en mémoire. `redis_auth` est ici une variable de câblage de plateforme que le wrapper ne **transmet pas** (Annexe), de sorte que le comportement `redis_auth` du socle ne peut pas être testé sur ce module.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_redis = true      # redis_host empty: the foundation falls back to the shared NFS VM, which co-hosts Redis
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Une nouvelle révision avec les variables Redis (~2 min). `enable_redis` n'est pas modifiable en toute sécurité
via le formulaire ; sur ce module, rien d'autre ne change.

#### Étape 3 — Vérifier {#step-3--verify-14}

L'injection elle-même est vérifiée sur `Odoo_CloudRun`, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS|NFS_SERVER_IP"
curl -s "$SERVICE_URL/health"
```

Attendez-vous à ce que `REDIS_HOST` soit égal à l'adresse du serveur NFS, `REDIS_PORT = 6379` et
`REDIS_URL = redis://<ip>:6379` — et à ce que Gotify reste inchangé : `/health` renvoie la même chose qu'avant, et
rien concernant Redis n'apparaît dans le journal du service
(`gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50`).

#### Points de vigilance {#watch-out-for-14}

- Redis ne rend pas une seconde instance sûre (Lab 4) : les flux de Gotify restent par instance.
- `enable_redis = true` sans `redis_host` repose sur un serveur NFS ; avec `enable_nfs = false`
  et aucun serveur détectable, le plan échoue car il n'y a pas d'hôte sur lequel replier.

#### Rétablir {#revert-14}

```hcl
enable_redis = false
```

Les variables Redis quittent la révision.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (par ex., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est activée (true), les violations VPC-SC sont consignées dans les logs mais ne sont pas bloquées — recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour (Update)** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; le déploiement (apply) réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-15}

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

#### Points de vigilance {#watch-out-for-15}

- `vpc_sc_dry_run = false` lors de la première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une adresse IP manque dans les niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-15}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une
   révision immuable ; le trafic bascule vers la plus récente en bonne santé) :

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
- **404 sans logs de conteneur :** lisez le titre de la page (Lab 15) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le front-end comme `/healthz`), ou 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **200 mais l'application est cassée :** lisez le corps de `/health` et pas seulement son statut — `"database"` autre que `green` pointe vers Cloud SQL.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle en échec :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Service frère injoignable (`404` de l'intérieur) :** `additional_services` sont des services internes uniquement et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (lab 13).
- **Test de disponibilité (uptime check) en échec sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/health` (Lab 14). Aucun test de disponibilité : le service passe à l'échelle à zéro (scales to zero).
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec une opération écriture-redémarrage-lecture (Lab 11) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces gard-fous se déclenchent avant qu'aucun changement ne soit effectué (Labs 5, 2, 10).
- **Échec de la construction ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec sous Cloud Build → Historique (History).
- **403 / Erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Si une barrière est active, toute identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors d'un démarrage à froid (cold start) :** le quota de processeur Cloud Run régional est saturé par les services toujours actifs (always-on) ; réduisez l'échelle des autres avec `min_instance_count = 0` et patientez quelques minutes.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : le service Cloud Run, la base de données et l'utilisateur de l'application, les secrets Secret Manager, les buckets GCS, les jobs Cloud Run et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

Les labs de fonctionnalités peuvent laisser derrière eux des éléments que le module ne gère pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 5 | Un rôle supplémentaire accordé via `additional_cloudrun_sa_roles` (création uniquement) | `gcloud projects remove-iam-policy-binding` (illustré dans le Lab 5) |
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Bucket `$PROJECT-gotify-lab-sql` et local `01-create.sql` / `02-insert.sql` | `gcloud storage rm -r "gs://$PROJECT-gotify-lab-sql"` ; supprimez les fichiers locaux |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Gotify pour les tâches 3 à 6 {#gotify-specific-notes-for-tasks-36}

- **Mise à niveau de Gotify.** Éinglelez `application_version` sur un tag de version (Lab 3) ; `latest` reste en
  version 2.9.1 jusqu'à ce que l'épinglage du module change. Gotify migre ses tables lors du premier démarrage de la nouvelle
  révision, effectuez donc une sauvegarde au préalable (Lab 7).
- **Le mot de passe administrateur est défini une seule fois.** `GOTIFY_DEFAULTUSER_PASS` est appliqué uniquement à une
  base de données vide. Modifiez les mots de passe dans Gotify (**Users**) ; la rotation du secret n'a aucun effet sur une
  installation existante.
- **Reconnexion des clients.** Chaque nouvelle révision, et chaque `timeout_seconds` (Lab 4), met fin aux
  flux WebSocket ; les clients se reconnectent d'eux-mêmes. Les messages postés alors qu'un client était
  déconnecté se trouvent toujours dans la base de données et apparaissent lors de sa reconnexion.
- **La révision ne devient jamais prête.** Lisez d'abord le journal de la révision. Le point d'entrée affiche l'hôte, le
  nom et l'utilisateur de la base de données qu'il utilise (`Starting Gotify...`) ; une erreur de connexion à cet endroit indique un problème
  avec Cloud SQL, et non avec Gotify. L'attente du démarrage de la base de données s'applique uniquement aux hôtes TCP ; sur Cloud Run,
  `DB_HOST` est le répertoire de sockets, de sorte que Gotify se connecte immédiatement.
- **Images d'application corrompues.** Le partage NFS n'est pas monté sur `/app/data` (Lab 11).
- **Suppression.** La suppression du déploiement supprime la base de données Gotify — chaque utilisateur, application,
  jeton de client et message. Les images sur le partage NFS appartiennent à un partage que le module ne
  supprime pas avec la base de données ; elles sont inutilisables sans la base de données. Effectuez d'abord un export
  (Lab 7) si vous risquez d'avoir besoin des données.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre des déploiements. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `75` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage (pruning). Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Non transmis par ce wrapper.** `additional_containers`, `container_resources`, `redis_auth`,
`job_execution_wait_timeout`, `module_writable_secret_ids`, `prereq_subnet_cidr_override`,
`requires_services`, `require_services_gcp_module` et `technical_support_users` sont déclarés dans
`variables.tf` mais ne sont jamais transmis au socle ni à la configuration de Gotify. Par conséquent, sur ce module,
les valeurs par défaut du socle s'appliquent, quels que soient leurs réglages ; les deux lignes indiquant *Non référencé*
se trouvent dans la même position. Les descriptions de `redis_auth` et `additional_containers` ci-dessus
décrivent le socle, et non ce module. Le dimensionnement est défini avec `cpu_limit` et `memory_limit`
(Lab 4), et non `container_resources`.

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajoutez des destinataires d'alertes et des libellés de coûts, et exécutez Gotify sous son propre compte de service au lieu de celui partagé par le locataire |
| Lab 3 — Identité de l'application | Éinglelez `application_version` sur une version de Gotify et tracez la nouvelle image et la révision qu'elle produit |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnez le processeur et la mémoire, comprenez pourquoi Gotify exécute exactement une instance toujours active, remplacez le build de l'image et répartissez le trafic entre les révisions |
| Lab 5 — Ingrès, VPC et IAP | Contrôlez qui peut accéder à l'URL `run.app`, ajoutez l'authentification Google en amont de Gotify et accordez un rôle supplémentaire au compte d'exécution |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Organisez des scripts SQL ordonnés dans un bucket et demandez au module de les exécuter sur la base de données Gotify ; découvrez comment le serveur NFS est choisi |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placez Gotify derrière un équilibreur de charge HTTPS global, un WAF et un CDN, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajoutez un bucket et un point de montage GCS Fuse, et prouvez que les images importées par Gotify se trouvent sur le partage NFS et non sur le disque du conteneur |
| Lab 12 — Base de données sous-jacente | Trouvez la base de données et les identifiants de Gotify, identifiez les paramètres qui les nomment réellement et exécutez une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs Cron, services supplémentaires et sidecars | Ajoutez un job Cloud Run planifié et un service Cloud Run secondaire, prouvez que ce dernier n'est accessible que via le VPC et découvrez quel job intégré s'exécute à côté du vôtre |
| Lab 14 — Observabilité et santé | Découvrez quels sont les quatre paramètres de sonde actifs de Gotify, créez un test de disponibilité sur `/health` et ajoutez une règle d'alerte personnalisée |
| Lab 15 — Accès et mise en réseau | Restreignez l'ingrés, acheminez tout l'égrès par le VPC, épinglez le réseau et distinguez les trois erreurs 404 de Cloud Run |
| Lab 16 — Cache Redis | Voyez ce que les paramètres Redis injectent et confirmez que Gotify les ignore |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
