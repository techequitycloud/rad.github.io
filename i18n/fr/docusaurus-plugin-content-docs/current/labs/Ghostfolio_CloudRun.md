---
title: "Ghostfolio sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Ghostfolio sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Ghostfolio_CloudRun.md @ ce7fdd13 sha256:4ae55d741f65 -->

# Ghostfolio sur Cloud Run — Guide de lab {#ghostfolio-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Ghostfolio_CloudRun)**

## Vue d’ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 40 à 50 minutes, dont la majeure partie à attendre le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 7 à 8 heures.

Ghostfolio est une application de gestion de patrimoine open source permettant de suivre la valeur nette, les portefeuilles d'investissement et la répartition des actifs entre les comptes. C'est une API NestJS dotée d'un front-end Angular, utilisant Prisma sur PostgreSQL et Redis pour la mise en cache et sa file d'attente de jobs. Le module **Ghostfolio on Cloud Run** le déploie en tant que service Cloud Run v2 (gen2) écoutant sur le port 3333, adossé à Cloud SQL pour PostgreSQL 15. C'est une surcouche légère : les éléments spécifiques à Ghostfolio proviennent de la configuration partagée de l'application Ghostfolio — une image personnalisée construite à partir de `ghostfolio/ghostfolio` dont le point d'entrée (entrypoint) assemble le `DATABASE_URL` de Prisma à partir des variables `DB_*` de la plateforme, copie la variable du mot de passe Redis de la plateforme sur le nom lu par Ghostfolio, puis passe le relais au propre script de démarrage de l'image (qui applique les migrations Prisma, peuple la base de données et démarre le serveur) ; le job `db-init` qui crée le rôle et la base de données ; et deux secrets générés, `ACCESS_TOKEN_SALT` et `JWT_SECRET_KEY`. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du module socle App_CloudRun. Ghostfolio conserve son état dans PostgreSQL et Redis ; le module ne crée aucun bucket d'application ni aucun montage NFS, et récupère Redis depuis le serveur NFS partagé qu'exécute `Services_GCP`.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non les fonctionnalités de portefeuille de Ghostfolio. C'est plusieurs labs en un : tout le monde déploie et vérifie un socle de base, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployer un socle de base avec les valeurs par défaut et le vérifier, y compris la connexion. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Ghostfolio avec les valeurs par défaut, se connecter et identifier chaque ressource créée | 30 à 40 min | Socle | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coûts, et exécuter Ghostfolio sous son propre compte de service au lieu de celui partagé par le tenant | 20 à 25 min | Non | Isolation uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Épingler `application_version` et tracer la nouvelle image et révision qu'il produit | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid, décider si Ghostfolio a besoin de CPU entre les requêtes et répartir le trafic entre les révisions | 30 à 40 min | Oui (instance always-on) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google devant Ghostfolio | 15 à 30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et voir quel fichier une restauration lit réellement | 20–30 min | Faible | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Placer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données Ghostfolio | 20 à 30 min | Non | Importer deux fichiers `.sql` (illustrés) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Placer un équilibreur de charge HTTPS mondial, un WAF et un CDN devant Ghostfolio, sur un domaine nip.io ou personnalisé | 30 à 45 min | Oui (équilibreur de charge, Cloud Armor) | Domaine personnalisé uniquement : un DNS que vous contrôlez |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un montage GCS Fuse, et prouver qu'un fichier écrit à cet emplacement survit à une nouvelle révision | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Ghostfolio, voir quels paramètres les nomment réellement, et exécuter une rotation automatique des mots de passe de bout en bout | 30 à 40 min | Faible | Aucun |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Ajouter votre propre job d'initialisation enchaîné, un job planifié qui vérifie les réponses de Ghostfolio, et un service Cloud Run compagnon dont l'URL est injectée | 30–40 min | Small | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de santé de la base de données et de Redis de Ghostfolio, créer un test de disponibilité et une règle d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir d'où provient le Redis requis par Ghostfolio, quelles variables le transportent, et comment le paramètre `redis_auth` les modifie | 15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Ghostfolio depuis la plateforme RAD, se connecter et localiser chaque ressource qu'il provisionne.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes
  de service partagés dont dépend ce module). Vous n’avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s’il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la
  tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l’autorisation de déployer des modules dans le projet.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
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

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Ghostfolio (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme build l'image Ghostfolio dans Cloud Build, crée le mot de passe de la base de données et les
   deux secrets Ghostfolio, exécute le job `db-init` (il crée le rôle et la base de données) et
   démarre le service. À chaque démarrage, l'image applique les migrations Prisma de Ghostfolio et initialise
   la base de données avant que le serveur ne soit à l'écoute, de sorte que la première révision prend quelques minutes
   pour devenir prête. Les premiers déploiements prennent environ **20 à 35 minutes** (Cloud SQL et le build de l'image
   dominent ; ces deux étapes sont ignorées lorsque `Services_GCP` fournit déjà la base de données et que l'image est mise en cache).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~ghostfolio" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

Le socle avec les valeurs par défaut : 1 vCPU / 1 GiB, mise à l'échelle à zéro (`min_instance_count = 0`), au plus une
instance (`max_instance_count = 1`), facturation du CPU basée sur les requêtes, sondes de démarrage et de vivacité HTTP sur `/api/v1/health`, le
socket Cloud SQL monté à `/cloudsql` (le job `db-init` l'utilise ; Ghostfolio lui-même ne l'utilise pas —
voir la Tâche 2), Redis actif (`enable_redis = true`) sans montage NFS propre (`enable_nfs = false`),
et aucun bucket applicatif : le seul bucket est le bucket de sauvegardes du socle.

**Redis doit être joignable avant de déployer.** Ghostfolio ne démarrera pas sans Redis. Avec
`redis_host` vide, le socle pointe Ghostfolio vers le Redis qui s'exécute sur le serveur NFS partagé
de `Services_GCP`, même si ce module ne monte aucun partage NFS. Dans un projet sans un tel
serveur et sans `redis_host`, le plan échoue avec un message l'indiquant ; rien n'est créé (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet Google Cloud dans lequel toutes les ressources du module sont déployées (par ex., 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Ghostfolio est opérationnel et connecté **à la fois** à sa base de données et à Redis :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"          # expect 200
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$SERVICE_URL/"   # expect a 301 to /en
   ```

   `/api/v1/health` est l'URL appelée par les deux sondes ; les descriptions des variables indiquent qu'elle renvoie
   503 jusqu'à ce que la base de données et Redis soient tous deux joignables. Dans l'enregistrement du 2026-09-10, elle a répondu
   **200**, et `/` a répondu **301** à `/en` (la redirection de locale Angular) — c'est pourquoi `/` n'est
   pas un chemin de santé pour cette application.

2. Vérifiez ce que le câblage de démarrage a fourni à Ghostfolio :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_IP','DB_NAME','DB_USER','REDIS_HOST','REDIS_PORT','REDIS_URL','NFS_SERVER_IP','NODE_ENV','ACCESS_TOKEN_SALT','JWT_SECRET_KEY')})"
   ```

   Attendu : `DB_HOST` est le répertoire du socket Cloud SQL `/cloudsql/<project>:<region>:<instance>`
   et `DB_IP` l'IP privée de l'instance ; `DB_NAME` et `DB_USER` sont les noms que le socle
   a créés à partir du nom du service (et non `ghostfolio`) ; `REDIS_HOST` est l'IP privée
   du serveur NFS partagé, avec `REDIS_PORT = 6379` et `REDIS_URL = redis://<that-ip>:6379` ; `NODE_ENV =
   production` ; `ACCESS_TOKEN_SALT` et `JWT_SECRET_KEY` sont des références de secrets. `DATABASE_URL` n'est
   pas présent dans la révision : l'entrypoint le construit au démarrage, **toujours via TCP vers `DB_IP`** avec
   `sslmode=no-verify` (Prisma rejette le certificat de Cloud SQL en mode de vérification, et un
   chemin de socket ne peut pas être écrit dans un hôte d'URL), de sorte que le socket monté n'est pas ce que Ghostfolio
   utilise. L'enregistrement du 2026-09-10 a trouvé `REDIS_HOST` défini sur l'adresse du serveur NFS et un
   `PING` Redis depuis l'intérieur du conteneur répondant `PONG`.

3. **Connectez-vous** avec celui-ci en tant que **Security Token** (il n'y a pas de nom) avec le mot de passe généré, puis modifiez-le :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~ghostfolio.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les inconnus ne peuvent pas créer de compte sur un nouveau site. L'administrateur peut également ouvrir l'inscription dans la page d'administration ; avec `auto`, le module laisse ce choix intact.

4. Découvrez ce que le socle a créé d'autre :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~ghostfolio" --format="value(name)"
   # the DB password plus …-ghostfolio-access-token-salt and …-ghostfolio-jwt-secret-key
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   # only gcs-$SERVICE-backups
   ```

   Les deux secrets Ghostfolio portent le nom du préfixe de locataire (`secret-<tenant-prefix>-ghostfolio-…`),
   et non le nom du service, c'est pourquoi le filtre ci-dessus utilise `ghostfolio`. **Ne remplacez
   jamais `ACCESS_TOKEN_SALT`** : il hache chaque Security Token, de sorte qu'une nouvelle valeur verrouille tous les utilisateurs.
   `JWT_SECRET_KEY` signe les sessions ; le remplacer déconnecte tout le monde. L'enregistrement du 2026-09-10
   a confirmé que les deux sont stables : un Security Token créé avant une nouvelle révision forcée s'est quand même connecté
   par la suite.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter
> Ghostfolio sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant que destinataires des alertes de surveillance. (par ex., ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par ex., &#123; env = "prod", team = "sales" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "finance" } # lowercase keys/values
dedicated_service_account_id = "ghostfolio-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: ghostfolio-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~ghostfolio-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Ghostfolio still starts under the new identity (secrets, database and Redis all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réoriente chaque job et le service ; faites-le
  pendant une période calme. Le vider ramène Ghostfolio sur le compte partagé.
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

> **Objectif :** versionner Ghostfolio délibérément et suivre un changement de version jusqu'à une nouvelle image et révision.

**Vous allez :** épingler `application_version` et observer le déploiement d'un nouveau build et d'une nouvelle révision · voir quels
champs de nommage ce module utilise réellement · confirmer quel nom ne doit jamais changer.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"ghostfolio"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (par ex., 'ghostfolio', 'ghostfolio-prod') |
| `display_name` | `"Ghostfolio"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance. (par ex., 'Ghostfolio', 'Ghostfolio Production') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par ex., 'Ghostfolio - Open-source wealth management software') |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image de conteneur et utilisé pour le suivi du déploiement. Utilisez 'latest' pour la version stable la plus récente ou épinglez une version spécifique. (par ex., 'latest', '0.50.0') |

#### Étape 1 — Configurer {#step-1--configure-1}

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` est le tag `ghostfolio/ghostfolio` à partir duquel l'image est buildée (il devient le
  argument de build `GHOSTFOLIO_VERSION`). Le `latest` par défaut suit l'amont ; Docker Hub
  publie un véritable tag `latest` pour cette image.
- `display_name` devient le nom d'affichage de l'application (utilisé, par exemple, sur le tableau de bord
  de surveillance), et `description` la description enregistrée sur le service Cloud Run. Tous deux sont en texte
  libre et ne modifient en rien la façon dont Ghostfolio s'exécute.
- `application_name` est la base de chaque nom de ressource (voir *Attention à*).

```hcl
application_version = "<a Ghostfolio release tag>"   # e.g. a tag published for ghostfolio/ghostfolio; was "latest"
display_name        = "Ghostfolio (lab)"            # free text, safe to change any time
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour** en mode avancé. Le changement de version lance Cloud Build (environ 5 à 10 minutes) et
crée un nouveau réplica ; lors de son premier démarrage, Ghostfolio applique les nouvelles migrations Prisma. Rien
n'est détruit.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The image the revision runs
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Attendez-vous à une nouvelle référence d'image (ou digest), à un nouveau réplica à 100 % et à ce que `/api/v1/health` réponde
toujours 200. Connectez-vous avec votre Security Token : vos comptes sont toujours là, car ils résident
dans Cloud SQL et non dans le réplica.

#### Pour aller plus loin {#explore-further-1}

- Avec `latest`, le tag est réutilisé, il est donc impossible de deviner ce qui s'exécute d'après le tag. Lisez plutôt le **digest** de l'image depuis le réplica (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez avec la *même* version : aucun nouveau build ni aucune nouvelle révision n'est créé — une reconstruction nécessite un changement de version.

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Les deux sont intégrés dans chaque nom de ressource ; un changement crée un service, une base de données et des secrets totalement neufs — incluant un nouveau `ACCESS_TOKEN_SALT`, de sorte qu'aucun Security Token existant ne fonctionne plus avec — et laisse les anciens orphelins.
- Un retour arrière (rollback) n'est pas pris en charge par les migrations Prisma ; effectuez une sauvegarde (Lab 7) avant de déplacer `application_version` dans un sens ou dans l'autre.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.

#### Rétablir {#revert-1}

```hcl
application_version = "latest"
display_name        = "Ghostfolio"
```

Le retour à `latest` déclenche un autre build.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Ghostfolio, supprimer les démarrages à froid et déployer en toute sécurité avec
> la répartition du trafic.

**Vous allez :** augmenter le CPU et la mémoire · garder une instance active · tagger et répartir le trafic entre réplicas ·
voir quels champs d'exécution sont actifs.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance facturée 24h/24 · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Indique si le service Cloud Run doit être déployé. Définissez sur false pour provisionner uniquement l'infrastructure sous-jacente sans déployer le conteneur Ghostfolio. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur (par exemple, « 1000m », « 2000m »). |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. (ex. '1Gi', '2Gi') |
| `cpu_always_allocated` | `false` | Oui | Si défini sur true, le conteneur conserve son CPU entre les requêtes (facturation basée sur l'instance). Valeur par défaut (false) : le CPU n'est actif que pendant le traitement d'une requête, ce qui coûte moins cher. Ghostfolio exécute des jobs planifiés et une file d'attente à l'intérieur du conteneur (données de marché toutes les heures, jobs quotidiens et hebdomadaires) ; avec la valeur par défaut, ils se mettent en pause entre les requêtes, ce qui fait que les prix peuvent être obsolètes jusqu'à ce que quelqu'un ouvre le site. Pour un travail ponctuel, définissez cette valeur sur true et min_instance_count sur 1 ; cela implique le coût d'un conteneur toujours actif. |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité en permanence. Définissez sur 0 pour un dimensionnement à zéro ou sur 1+ pour éliminer les démarrages à froid. (ex. 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Valeur par défaut : 1. Chaque conteneur exécute le calendrier de collecte de données de Ghostfolio, de sorte qu'avec plusieurs instances, les mêmes données de marché sont récupérées une fois par conteneur. N'augmentez cette valeur que si vous l'acceptez. (ex. 1) |
| `container_port` | `3333` | Oui | Port TCP sur lequel l'application Ghostfolio écoute à l'intérieur du conteneur. Par défaut : 3333 (le DEFAULT_PORT propre à Ghostfolio). (ex. 3333) |
| `execution_environment` | `"gen2"` | Oui | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour une meilleure prise en charge du réseau. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour une requête unique avant le renvoi d'une erreur de délai d'attente 504. Plage valide : 0–3600. (ex. 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injecte un sidecar Cloud SQL Auth Proxy dans le service Cloud Run pour des connexions sécurisées par socket Unix vers Cloud SQL. À désactiver uniquement en cas de connexion via TCP avec une IP directe. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez 'custom' pour compiler à partir du Dockerfile inclus via Cloud Build (par défaut), ou 'prebuilt' pour déployer directement une image existante depuis un registre. |
| `container_image` | `""` | Oui | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Ghostfolio par défaut construite par le module. À surcharger lors du déploiement d'une image personnalisée ou mise en miroir. (ex. 'us-docker.pkg.dev/my-project/my-repo/ghostfolio:2.153.0') |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build et les arguments de build. Définissez enabled = false pour ignorer l'étape de build. |
| `max_revisions_to_retain` | `7` | Oui | Les révisions plus anciennes au-delà de ce nombre sont purgées après chaque apply (0 = ne jamais purger). |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource du service Cloud Run. (par ex., &#123; "run.googleapis.com/cloudsql-instances" = "projet:région:instance" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource du service Cloud Run. (ex. &#123; category = "crm", tier = "frontend" }) |
| `traffic_split` | `[]` | Oui | Répartition du trafic entre les révisions Cloud Run. La somme de toutes les entrées doit être égale à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers où le socket Unix Cloud SQL Auth Proxy est monté. Utilisé uniquement lorsque enable_cloudsql_volume est à true. (par ex., '/cloudsql') |

#### Étape 1 — Configurer {#step-1--configure-2}

**Notes spécifiques au module.** `container_build_config` surcharge les propres paramètres de build de la configuration Ghostfolio uniquement pour les clés dont vous définissez une valeur non vide ; la valeur par défaut (`enabled = true`) conserve le Dockerfile et le contexte du module. `container_image_source = "prebuilt"` déployerait une image sans le point d'entrée de ce module, qui est ce qui construit `DATABASE_URL` et associe le mot de passe Redis — conservez `custom`. `container_port` doit rester `3333`. `max_revisions_to_retain` purge les anciennes révisions après chaque apply réussi (les révisions qui desservent actuellement du trafic sont conservées) ; cela ne modifie pas le service en cours d'exécution. La valeur par défaut est d'une instance au maximum : chaque conteneur exécute le calendrier de collecte de données de Ghostfolio, de sorte qu'avec plusieurs instances, les mêmes données de marché sont récupérées une fois par conteneur. L'état de Ghostfolio réside dans Cloud SQL et son cache ainsi que sa file d'attente se trouvent dans le Redis partagé, vous pouvez donc augmenter `max_instance_count` si vous l'acceptez. |

```hcl
cpu_limit          = "2000m"   # 2 vCPU: faster start-up (migrations + seed run on every boot)
memory_limit       = "2Gi"
min_instance_count = 1         # no cold starts for people opening the dashboard
max_instance_count = 1         # the default: one data-gathering schedule
timeout_seconds    = 600
service_labels     = { tier = "finance" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à compte sur place du service et à **un nouveau réplica**. Comptez environ 3 à 5 minutes, plus le temps de démarrage de Ghostfolio.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`timeoutSeconds: 600`, ainsi que votre libellé et votre annotation. Vérifiez ensuite qu'une instance reste active : attendez 20 minutes sans trafic et chronométrez une requête — elle doit répondre rapidement au lieu de subir un démarrage à froid qui inclut les migrations et le jeu de données initial (seed) de Ghostfolio.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"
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
- **CPU entre les requêtes.** Le module utilise par défaut `cpu_always_allocated = false` ; Ghostfolio exécute des jobs planifiés et une file d'attente à l'intérieur du conteneur (données de marché chaque heure, jobs quotidiens et hebdomadaires). Avec la valeur par défaut, ils se mettent en pause entre les requêtes, de sorte que les prix peuvent être obsolètes jusqu'à ce que quelqu'un ouvre le site. Pour un travail effectué à l'heure, définissez `cpu_always_allocated = true` **et** `min_instance_count = 1` ; cela implique le coût d'un conteneur toujours actif. Cet effet n'a pas été mesuré sur ce module.
- Essayez `min_instance_count = 2` avec `max_instance_count = 1` pour voir la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `container_port` doit rester à 3333 ; Ghostfolio y écoute.
- Chaque démarrage exécute les migrations Prisma et le seed avant que le serveur ne soit à l'écoute. La sonde de démarrage (startup) accorde environ deux minutes et demie (délai de 30 s, puis 12 échecs espacés de 10 s) ; un démarrage lent après un changement de version qui ajoute des migrations peut dépasser cette limite. Le lab 14 montre comment l'élargir.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible ; revenir à 0 supprime le test de disponibilité.
- Ne désactivez pas Redis pour réduire les coûts (lab 21) : Ghostfolio ne démarrera pas sans lui.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "1Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et arrête la facturation continue (always-on).

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Ghostfolio et exiger une
> connexion Google avant que quiconque n'accède à la page d'accueil de Ghostfolio.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"all"` | Oui | Contrôle les sources de trafic autorisées à atteindre le service Cloud Run. Utilisez 'all' pour autoriser le trafic Internet public, 'internal' pour un accès réservé au VPC. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Contrôle le trafic sortant acheminé via le réseau VPC. Utilisez 'ALL_TRAFFIC' pour acheminer tout le trafic sortant via le VPC, ou 'PRIVATE_RANGES_ONLY' pour le trafic RFC 1918 uniquement. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Ghostfolio. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |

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
curl -s "$SERVICE_URL/api/v1/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite de nouveau `ingress_settings = "all"` et confirmez que `/api/v1/health` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à Ghostfolio.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Filets de sécurité, sans marque :** configurez `enable_iap = true` sans aucun utilisateur ou dans un projet sans écran de consentement. Le plan échoue avant qu'aucun changement ne soit effectué. C'est voulu : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Ghostfolio inaccessible à tout le monde.
- `vpc_egress_setting = "ALL_TRAFFIC"` achemine les appels sortants de Ghostfolio (les fournisseurs de données de marché dont il récupère les prix) via Cloud NAT. Vérifiez que le service renvoie toujours 200. Redis et Cloud SQL se trouvent sur des adresses privées, ils sont donc atteints via le VPC dans les deux modes.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant interne (ingress) ; page `Error 404 (Not Found)!!1` de Google = permission d'invoqueur manquante ; erreur 404 propre à Ghostfolio = mauvais chemin.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP ajoute une connexion Google en amont de Ghostfolio ; Ghostfolio demande toujours son jeton de sécurité (Security Token) en aval. Le premier compte d'un nouveau site est créé avant que le site ne soit public.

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
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. Pour les valeurs sensibles, utilisez secret_environment_variables à la place. (par ex., &#123; LOG_LEVELS = "[\\"log\\",\\"error\\",\\"warn\\"]" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. (par ex., &#123; ALPHA_VANTAGE_API_KEY = "ghostfolio-alpha-vantage-key" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation de mot de passe avant de redémarrer le service Cloud Run (par ex. 90). |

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

Ghostfolio ignore les variables `LAB_*` et `API_KEY` ; elles illustrent seulement le mécanisme. Les véritables paramètres de Ghostfolio — par exemple la clé d'API d'un fournisseur de données de marché, que la description de `secret_environment_variables` illustre avec `ALPHA_VANTAGE_API_KEY` — vont dans ces mêmes deux maps.

**`enable_auto_password_rotation` et `rotation_propagation_delay_sec`** se trouvent dans ce groupe sur le formulaire de ce module, mais elles pilotent la rotation du mot de passe de la base de données détaillée dans le lab 12 de bout en bout ; ne les activez pas ici et utilisez plutôt le lab 12.

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec — les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Essayez `"604800"` sans `s` pour observer la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte clair.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.
- Ne placez pas `ACCESS_TOKEN_SALT` ou `JWT_SECRET_KEY` dans ces maps : le module les injecte déjà à partir de ses propres secrets, et une valeur différente bloquerait l'accès des utilisateurs (tâche 2).

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, et appliquez. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** planifier les sauvegardes de base de données, en lancer une à la demande et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention des sauvegardes · exécuter une sauvegarde à la demande et trouver le fichier · voir quel fichier une restauration lit réellement.
**Durée :** 20 à 30 min · **Coût :** faible (stockage Cloud Storage) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour les jobs automatisés de sauvegarde de base de données. Laissez vide pour désactiver. (par ex., '0 2 * * *' pour une exécution quotidienne à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données unique lors du déploiement. Configurez backup_source, backup_file et backup_format avant d'activer. |
| `backup_source` | `"gcs"` | **No** | Système source pour le fichier de sauvegarde. Utilisez 'gcs' pour Cloud Storage ou 'gdrive' pour Google Drive. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'identifiant de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. |

#### Étape 1 — Configurer {#step-1--configure-5}

**`backup_uri` n'est pas utilisé.** L'importation lit le fichier nommé dans `backup_file` sur le formulaire (par défaut `backup.sql`) depuis `gs://gcs-$SERVICE-backups/` ; rien ne prépare ce fichier pour Ghostfolio, vous devez donc d'abord importer votre dump sous ce nom (voir *Pour aller plus loin*).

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
- **Restauration (à lire dans le code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant des données, l'importation s'arrête et ne modifie rien. Par conséquent, effectuez un deuxième déploiement avec un autre `application_name` et un autre `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Ghostfolio applique toutes les migrations plus récentes lors de son prochain démarrage.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- Un dump restauré dans un déploiement différent n'est utilisable avec les jetons de sécurité propres à ce déploiement que s'il possède également le même `ACCESS_TOKEN_SALT` ; les empreintes (hashes) des jetons stockés ont été générées avec l'original.
- Activer `enable_backup_import` sans avoir préalablement importé `backup.sql` génère un job d'import sans fichier à lire.
- La sauvegarde couvre PostgreSQL uniquement. Redis contient le cache et la file d'attente des jobs de Ghostfolio, qu'il reconstitue ; rien dans Redis ne nécessite de sauvegarde.

#### Rétablir {#revert-5}

```hcl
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
| `github_token` | `""` | Yes | Jeton d'accès personnel (Personal Access Token) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. (par ex., '87654321') |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du déclencheur Cloud Build. Contrôle quelles branches et quels chemins de fichiers activent le build. |
| `enable_cloud_deploy` | `false` | **No** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Nécessite que enable_cicd_trigger soit à true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans Services_GCP (binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (pas de configuration externe) :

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

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont supprimés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données Ghostfolio dans le cadre d'un déploiement.

**Vous allez :** stocker deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts. Ghostfolio ne disposant pas de bucket d'application, ce lab utilise le bucket `gcs-$SERVICE-backups` du socle, qui existe toujours, sous son propre préfixe `sqlscripts/`.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL à exécuter. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin au sein du bucket GCS à partir duquel les scripts SQL sont exécutés. Requis lorsque enable_custom_sql_scripts est à true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-7}

Stockez deux scripts dont le second dépend du premier, de sorte qu'un mauvais ordre entraînerait un échec explicite.
Ils utilisent leur propre table et ne touchent pas aux tables de Ghostfolio :

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                     # prove the app user has enough privilege
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Crée et exécute le job `$SERVICE-custom-sql` (~2 à 3 min) ; l'apply échoue si un script échoue.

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
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables de Ghostfolio de cette manière : ses migrations Prisma gèrent ce schéma.
- Conservez les scripts sous leur propre préfixe, indépendamment des sauvegardes dans `backups/`. Rien ne les supprime : le job de sauvegarde (Lab 7) ne supprime que ses propres anciennes archives.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false`, puis videz le bucket et le chemin ; faites un apply. Supprimez les fichiers
stockés : `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. La table `lab_order` reste
dans la base de données ; supprimez-la depuis Cloud SQL Studio si vous le souhaitez.

---

### Lab 10 — Cloud Armor, domaines et Artifact Registry (Groupe 10) {#lab-10--cloud-armor-domains--artifact-registry-group-10}

> **Objectif :** placer Ghostfolio derrière un équilibreur de charge HTTPS mondial doté d'un pare-feu d'application web (WAF),
> d'un CDN optionnel et d'un nom d'hôte avec un certificat géré.

**Vous allez :** activer Cloud Armor (qui crée l'équilibreur de charge et bascule le trafic entrant) · accéder
à Ghostfolio sur un nom d'hôte `nip.io` automatique · prouver que les sondes XSS et d'injection SQL sont bloquées · activer
le CDN.
**Durée :** 30 à 45 min (l'obtention du certificat prend la majeure partie du temps) · **Coût :** oui — une règle de transfert globale, une IP statique et une règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine personnalisé nécessite un DNS que vous contrôlez.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global. Lorsque cette option est activée, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages d'adresses IP CIDR autorisées à contourner les restrictions réseau pour l'accès administratif. (ex. : ['203.0.113.0/24']) |
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le DNS doit être configuré avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement les images de conteneur sans tag du dépôt Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc aucun effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver la suppression basée sur l'âge. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc aucun effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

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

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Ghostfolio through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"                            # 404
```

Attendu : `securityPolicy` pointe vers `$SERVICE-waf-policy`, `enableCDN` est `True`, les règles
comprennent votre plage administrative, les règles préconfigurées SQLi/XSS/LFI/RCE et un blocage basé sur le taux, et les deux URL de sonde renvoient **403**.

#### Pour aller plus loin {#explore-further-8}

- **Domaine personnalisé :** créez un enregistrement `A` pour `ghostfolio.<your-domain>` pointant vers `LB_IP`, puis définissez
  `application_domains = ["ghostfolio.<your-domain>"]`. Surveillez le certificat avec
  `gcloud certificate-manager certificates list --project="$PROJECT"` jusqu'à ce qu'il soit `ACTIVE`.
- Le trafic HTTP sur le port 80 est redirigé vers HTTPS tout en préservant l'hôte :
  `curl -sI "http://$LB_HOST/api/v1/health" | grep -i location`.
- Vérifiez les accès au CDN sur un élément statique (prenez un chemin `.js` ou `.css` dans le code source de la page
  de `https://$LB_HOST/en`) avec `curl -sI "https://$LB_HOST/<asset-path>" | grep -i -E "age|cache"`
  lors de requêtes répétées ; les réponses de l'API sont dynamiques.
- `enable_cdn = true` avec Cloud Armor désactivé fait échouer le plan ; essayez-le pour voir la protection.

#### Points de vigilance {#watch-out-for-8}

- **Les règles WAF prennent environ 5 à 10 minutes pour se propager** après l'apply ; les sondes peuvent renvoyer 200
  d'ici là. Patientez avant de conclure que la règle ne fonctionne pas.
- Une fois Cloud Armor activé, ouvrez Ghostfolio via le nom d'hôte de l'équilibreur de charge ; l'URL `run.app`
  est fermée. La connexion avec un jeton de sécurité (Security Token) via l'équilibreur de charge ne faisait pas partie du test de référence sur ce module.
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

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse, et prouver qu'un fichier écrit dans ce point de montage
> survit à une nouvelle révision.

**Vous allez :** ajouter un bucket et un point de montage GCS Fuse · écrire un fichier dans le bucket · forcer une nouvelle
révision et le relire.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés KMS et des clés ; elles n'ont pas été testées lors du test de référence.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **No** | Liste de buckets GCS à provisionner pour l'application. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS). Non requis pour Ghostfolio (pas de stockage massif de fichiers ou de médias) ; inclus pour la compatibilité de la plateforme. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : '/mnt/nfs') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **No** | Liste de buckets GCS à monter en tant que volumes du système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **No** | Si défini sur true, crée une clé KMS Artifact Registry et accorde à l'identité de service AR le rôle d'chiffreur/déchiffreur (encrypter/decrypter). |

#### Étape 1 — Configurer {#step-1--configure-9}

**Où Ghostfolio stocke ses données.** Dans PostgreSQL (portefeuilles, comptes, activités, utilisateurs) et Redis (cache et file d'attente de jobs). La configuration de Ghostfolio ne crée aucun bucket ni aucun volume pour l'application, et `enable_nfs` prend par défaut la valeur `false`, de sorte que la révision n'a aucun point de montage NFS. Les paramètres NFS de ce groupe (`nfs_mount_path`, `nfs_instance_name`, `nfs_instance_base_name`) n'ont d'importance que si vous
activez `enable_nfs`, ce dont Ghostfolio n'a pas besoin. Notez que désactiver le NFS (**off**) ne désactive pas Redis : Redis provient du serveur NFS partagé, que ce module le monte ou non (Lab 21).
Les buckets et points de montage que vous ajoutez ici sont destinés à votre propre usage, par exemple pour un emplacement d'exportation.

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume supplémentaire. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media and /cloudsql (no NFS volume)
```

**Écriture, redémarrage, lecture.** Écrivez un objet dans le bucket, forcez une nouvelle révision et confirmez que l'objet est toujours présent :

```bash
echo "lab file $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

```bash
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"     # the same text
```

Le point de montage est le bucket, de sorte que le contenu survit à chaque révision. Les propres données de Ghostfolio survivent à une nouvelle révision pour une raison différente — elles se trouvent dans Cloud SQL : l'enregistrement du 2026-09-10 a créé un compte, forcé une nouvelle révision (`00002`) et relu le compte. (Le **Update** suivant supprime à nouveau la variable `LAB_RESTART` ; cela est sans conséquence.)

#### Pour aller plus loin {#explore-further-9}

- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu
  (`force_destroy` a la valeur true par défaut).
- Ghostfolio n'écrit dans aucun point de montage, rien de ce que vous ajoutez ici ne modifie donc ce qu'il persiste.

#### Rétablir {#revert-9}

```hcl
storage_buckets = []
gcs_volumes     = []
```

Ceci supprime `gcs-$SERVICE-media` et le montage supplémentaire.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** identifier l'identité de la base de données de Ghostfolio, voir quels paramètres la nomment réellement, et faire pivoter son mot de passe automatiquement sans perturber Ghostfolio.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte à partir de la révision · confirmer les variables qui sont inertes · activer la rotation automatique du mot de passe et l'exécuter de bout en bout.
**Durée :** 30–40 min · **Coût :** faible (un job de rotation et un petit service répartiteur) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Ghostfolio nécessite PostgreSQL (Prisma ORM). |
| `db_name` | `"ghostfolio"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL PostgreSQL. (ex. 'ghostfolio') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"ghostfolio"` | Oui | Nom de l'utilisateur de base de données créé pour l'application Ghostfolio. (ex. 'ghostfolio') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |

#### Étape 1 — Configurer {#step-1--configure-10}

**`db_name` et `db_user` ne désignent rien.** Le socle (foundation) crée toujours la base de données et l'utilisateur sous des noms dérivés du nom de service (`$SERVICE`, les tirets devenant des underscores) et les injecte en tant que `DB_NAME` et `DB_USER` ; le point d'entrée de Ghostfolio construit `DATABASE_URL` à partir de ceux-ci. Laissez ces deux éléments sur leurs valeurs par défaut. Les variables alias `DB_*` (`db_host_env_var_name` et les autres) sont des variables de câblage de plateforme dans ce module (Annexe), et non sur le formulaire ; Ghostfolio n'en a pas besoin. Les commutateurs de rotation des mots de passe se trouvent dans le groupe 6 du formulaire de ce module (Lab 6), mais c'est le lab qui les met en pratique :

```hcl
enable_auto_password_rotation  = true   # Group 6 on this form
rotation_propagation_delay_sec = 90     # Group 6 on this form
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute le job de rotation, un service répartiteur, un déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASSWORD"
```

Attendez-vous à ce que `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_IP` = l'IP privée (l'adresse à laquelle Ghostfolio se connecte réellement), `DB_NAME` et `DB_USER` soient égaux au nom de service avec des underscores, et `DB_PASSWORD` soit une référence de secret.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à une ligne indiquant la fin de la rotation, une nouvelle version `ENABLED` et la précédente `DISABLED` (conservée pour le retour arrière). Les instances lisent le mot de passe au démarrage — le point d'entrée de Ghostfolio le place dans `DATABASE_URL` une seule fois —, forcez donc une nouvelle instance (effectuez un **Update** avec une modification inoffensive telle que `environment_variables = { ROTATION_CHECK = "1" }`), puis vérifiez `/api/v1/health`, qui échoue tant que la base de données est inaccessible, ainsi que le journal des révisions pour y trouver les erreurs de connexion Prisma :

```bash
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"   # expect 200
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "prisma|P1000|P1001|authentication"
```

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `db_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) et `DB_NAME` reste inchangé.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve l'ancien mot de passe. Pour corriger ce problème, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **Ne modifiez pas `database_type`.** Ghostfolio s'exécute exclusivement sur PostgreSQL ; son point d'entrée construit une URL `postgresql://` et le job `db-init` utilise `psql`. Le formulaire ne propose que des versions PostgreSQL.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à une défaillance TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Définissez `enable_auto_password_rotation = false` et appliquez. Le job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 13 — Tâches cron, services additionnels et sidecars (Groupe 13) {#lab-13--cron-jobs-additional-services--sidecars-group-13}

> **Objectif :** exécuter vos propres travaux aux côtés de Ghostfolio — des jobs ponctuels, un job planifié et un service Cloud Run secondaire — en plus du job `db-init` intégré au module.

**Vous allez :** enchaîner votre propre job après le job intégré `db-init` · ajouter un job planifié qui vérifie les réponses de Ghostfolio · déployer un service secondaire et voir son URL injectée.
**Durée :** 30–40 min · **Coût :** faible (un service supplémentaire, passage à zéro) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Le job par défaut crée la base de données et le rôle Ghostfolio ; le conteneur du point d'entrée de Ghostfolio exécute les migrations Prisma et le remplissage (seeding) à chaque démarrage, aucun job de migration séparé n'est donc défini. |
| `cron_jobs` | `[]` | Yes | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Oui | Liste des services Cloud Run additionnels déployés aux côtés de l'application principale. À utiliser pour provisionner des services sidecar ou auxiliaires tels qu'un worker d'arrière-plan dédié (requis lorsque enable_redis = true et MESSAGE_QUEUE_TYPE = bull-mq). Chaque service est déployé en tant que service Cloud Run indépendant au sein du même projet et de la même région. |

**Quelles sont les valeurs par défaut.** Le seul job d'initialisation par défaut du module est `db-init`
(`postgres:15-alpine`, exécutant le `db-init.sh` de la configuration Ghostfolio) : il attend la base de données, crée le rôle et la base de données s'ils sont absents, accorde au rôle les droits sur le schéma `public`, et définit `execute_on_apply = true` et `max_retries = 3`. Il n'y a pas de job de migration : le script de démarrage de Ghostfolio exécute les migrations Prisma et le seed à chaque démarrage du service lui-même. Les jobs que vous listez s'exécutent en parallèle ; un job nommé `db-init` le remplace. Pour les entrées que vous ajoutez, la configuration Ghostfolio remplit par défaut tout ce que vous omettez (1 vCPU / 512 Mio, 1 200 s de délai d'attente, une nouvelle tentative, `execute_on_apply = false`).

La partie sidecar intégrée à la révision du lab Socle (`additional_containers`) n'est pas disponible ici : ce wrapper ne transmet pas `additional_containers` (Annexe).

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
initialization_jobs = [
  {
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
  },
]
cron_jobs = [{
  name = "ghostfolio-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/api/v1/health && echo ghostfolio-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"            # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
additional_services = [{
  name = "hello", image = "us-docker.pkg.dev/cloudrun/container/hello", port = 8080
  output_env_var_name = "LAB_HELLO_URL"                   # injected into Ghostfolio's container
}]
```

Un chemin relatif `script_path` est lu à partir du répertoire de travail du déploiement (le module wrapper), ce qui explique pourquoi l'entrée reformulée commence par `../Ghostfolio_Common` ; il s'agit du même script que celui utilisé par défaut.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-ghostfolio-ping` et son déclencheur de planificateur, ainsi que le service secondaire ; exécute `db-init` (de manière idempotente) puis `lab-marker`. Le service principal obtient une nouvelle révision transportant `LAB_HELLO_URL`. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-ghostfolio-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"                              # expect 17 * * * *   ENABLED
gcloud scheduler jobs run "$SERVICE-ghostfolio-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-ghostfolio-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # ghostfolio-ok
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" \
  --format="table(metadata.name,status.url)"                     # the main service and the sibling
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 LAB_HELLO_URL
```

Attendu : les deux jobs d'initialisation ont réussi, `lab-marker` après `db-init` ; le planificateur est `ENABLED` avec votre expression cron et l'exécution manuelle consigne `ghostfolio-ok` ; un second service existe ; et `LAB_HELLO_URL` contient l'URL du service secondaire. *L'ordre des jobs et le planificateur ont été vérifiés sur `Odoo_CloudRun` ; le paramètre `additional_services` fourni par l'appelant a été vérifié sur `App_CloudRun` ; non réexécuté sur Ghostfolio.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED` tandis que le job reste exécutable manuellement.
- L'entrée (ingress) du service secondaire est configurée par défaut sur interne uniquement, de sorte que `curl` depuis votre ordinateur portable obtient une erreur 404 sur l'entrée interne, tandis qu'un appelant situé à l'intérieur du VPC avec `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5) y accède.

#### Points de vigilance {#watch-out-for-11}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- Les jobs d'initialisation contournent le point d'entrée du conteneur Ghostfolio ; ce sont des conteneurs simples avec votre commande, de sorte qu'un job utilisant l'image Ghostfolio ne se voit pas attribuer `DATABASE_URL` construit pour lui.
- La description de `additional_services` mentionne un worker d'arrière-plan "requis lorsque… `MESSAGE_QUEUE_TYPE = bull-mq`". Ghostfolio ne possède pas un tel paramètre et ne nécessite aucun worker séparé ; ce texte provient d'un autre module.
- Une entrée `additional_services` hérite de `cpu_always_allocated` du service principal et fait l'objet d'une sonde HTTP sur `/` par défaut ; choisissez une image qui y répond.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

Le `db-init` par défaut du module revient ; vos jobs, le déclencheur et le service secondaire sont supprimés, et le service principal obtient une révision sans `LAB_HELLO_URL`.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** comprendre les sondes de santé de la base de données et de Redis de Ghostfolio, configurer un test de disponibilité (uptime check) qui vous alerte en cas de panne, et ajouter votre propre alerte de métriques.

**Vous allez :** lire les sondes en direct · voir quelles variables de sonde sont actives · élargir la sonde de démarrage · créer un test de disponibilité sur `/api/v1/health` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et `support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration de la sonde de démarrage (startup probe). L'endpoint GET /api/v1/health de Ghostfolio vérifie À LA FOIS la base de données et les connexions Redis, et renvoie 503 tant que les deux ne sont pas opérationnelles. Elle sert donc également de sas de disponibilité (readiness gate) pour les dépendances critiques de l'application. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. |
| `startup_probe_config` | voir `variables.tf` | Yes | Autre configuration de sonde de démarrage utilisant le format d'objet structuré. Prend le pas sur startup_probe lorsque les deux sont définies. |
| `health_check_config` | see `variables.tf` | Yes | Configuration alternative de la sonde de vivacité utilisant le format d'objet structuré. A priorité sur liveness_probe lorsque les deux sont définis. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration d'un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à Ghostfolio. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |

#### Étape 1 — Configurer {#step-1--configure-12}

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le service : la configuration de Ghostfolio les intègre et le socle récupère ses sondes à partir de là. Toutes deux sont en HTTP sur `/api/v1/health`, ce qui échoue jusqu'à ce que la base de données **et** Redis répondent. Par conséquent, un Redis défectueux se traduit par une révision qui ne devient jamais prête. `startup_probe_config` et `health_check_config` ne sont **pas utilisées** sur ce module, quelles que soient leurs descriptions concernant leur préséance.

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/v1/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "ghostfolio-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
startup_probe = {                   # more room for migrations after a version change
  enabled = true, type = "HTTP", path = "/api/v1/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30
}
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) et votre règle d'alerte,
et déploie une nouvelle révision pour la modification de la sonde. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : un `startupProbe` et un `livenessProbe`, tous deux `httpGet` sur `/api/v1/health`, la sonde de démarrage disposant désormais de `failureThreshold: 30` ; un test de disponibilité `$SERVICE-uptime-check` sur `/api/v1/health` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-ghostfolio-request-volume`. Dans la console, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Un test de disponibilité sur `/` échoue : `/` répond par une redirection 301 vers `/en`, et non 200.
- Ne pointez pas une sonde vers un chemin nécessitant un utilisateur connecté ; les sondes ne sont pas authentifiées.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/api/v1/health" }
alert_policies      = []
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** découvrir d'où provient le Redis requis par Ghostfolio, ce que le module transmet exactement à Ghostfolio à ce sujet, et comment la définition d'un mot de passe modifie ce comportement.

**Vous allez :** lire les variables Redis injectées et tracer leur provenance · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun (la VM NFS partagée de `Services_GCP` héberge également Redis). Ne réalisez la partie `redis_auth` que sur un déploiement que vous pouvez vous permettre de casser : le Redis partagé n'a pas de mot de passe, de sorte que Ghostfolio ne peut pas se connecter lorsqu'un mot de passe est défini.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Active Redis pour Ghostfolio. Obligatoire (non optionnel) : Ghostfolio utilise Redis pour la mise en cache des données de marché, les sessions et la gestion des files d'attente/jobs Bull, et ne pourra pas démarrer sans une connexion Redis valide. Vaut true par défaut. La VM NFS est utilisée comme hôte Redis sauf si redis_host est défini explicitement. Transmettez toujours cette valeur inconditionnellement à Ghostfolio_Common — ne conditionnez jamais à redis_host != "". |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Lorsque enable_redis = true et que ce paramètre est défini, l'hôte spécifié est utilisé. Lorsque enable_redis = true et que ce champ est laissé vide, l'adresse IP de la VM NFS de la plateforme est utilisée comme hôte Redis (nécessite enable_nfs = true). (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Port TCP du serveur Redis. Utilisé uniquement lorsque enable_redis est défini sur true. (ex. : '6379') |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification du serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

**Comment Ghostfolio obtient Redis.** Redis est obligatoire : les descriptions de variables indiquent que Ghostfolio l'utilise pour la mise en cache des données de marché, les sessions et sa file d'attente de jobs Bull, et qu'il ne démarrera pas sans lui. Le wrapper transmet `enable_redis` au socle sans modification. Lorsque `redis_host` est vide, le socle définit `REDIS_HOST` sur l'adresse du serveur NFS partagé, là où Redis s'exécute — **alors même que `enable_nfs` vaut `false`** et que rien n'est monté (la mention « nécessite `enable_nfs = true` » dans la description de `redis_host` est plus stricte que le code : un serveur NFS détectable suffit). Ghostfolio lit `REDIS_HOST`, `REDIS_PORT` et `REDIS_PASSWORD` ; le point d'entrée copie `REDIS_AUTH` du socle sur `REDIS_PASSWORD`, car le nom du socle ne peut pas être modifié.

```hcl
enable_redis = true
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min). La nouvelle révision ne deviendra pas prête : le Redis partagé n'accepte pas ce mot de passe, de sorte que `/api/v1/health` échoue et le trafic reste sur la révision précédente.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

Lisez les variables avant et après :

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injecté |
|---|---|
| `""` (référence) | `REDIS_HOST` = IP de la VM NFS, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| set | `REDIS_HOST`, `REDIS_PORT` = 6379, `REDIS_AUTH` comme référence de secret — **pas de `REDIS_URL`** |

Ghostfolio ne lit pas `REDIS_URL`, son retrait n'a donc aucune importance ici ; ce qui importe, c'est que le mot de passe transmis par le point d'entrée en tant que `REDIS_PASSWORD` corresponde à celui du serveur. L'enregistrement du 10-09-2026 a montré que le paramètre de base `REDIS_HOST` était défini sur l'adresse du serveur NFS et qu'un `PING` provenant de l'intérieur du conteneur répondait `PONG`, sans aucune erreur Redis dans les journaux.

`REDIS_HOST` est égal à `NFS_SERVER_IP` lorsque `redis_host` est vide — vérifiez les deux dans la même sortie.

#### Pour aller plus loin {#explore-further-13}

- Dans un projet sans serveur NFS détectable, `enable_redis = true` avec `redis_host = ""` et `enable_nfs = false` (les valeurs par défaut de ce module) fait échouer le plan, car il n'y a aucun hôte vers lequel se replier. Définissez `redis_host` sur un serveur Redis que vous gérez (par exemple Memorystore) ou activez `enable_nfs`.
- `redis_port = "6380"` modifie uniquement ce qui est injecté ; cela ne reconfigure pas Redis, ce qui ferait échouer la connexion de Ghostfolio.

#### Points de vigilance {#watch-out-for-13}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire l'URL elle-même à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée génère une application qui ne peut pas se connecter tandis que le déploiement réussit.
- **Ne définissez jamais `enable_redis = false` sur ce module.** Aucun `REDIS_HOST` n'est injecté et la sonde de santé de Ghostfolio ne réussit jamais.

#### Rétablir {#revert-13}

```hcl
redis_auth = ""
```

`REDIS_URL` revient, le secret d'authentification est supprimé et une nouvelle révision se connecte à nouveau à Redis.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Yes | Lorsque cette valeur est à true, les violations de VPC-SC sont journalisées mais ne sont pas bloquées. Définissez-la à false pour appliquer activement le périmètre. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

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

1. **Journaux** — depuis la CLI ou l’explorateur de journaux (Logs Explorer) :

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
- **La révision ne devient jamais prête, le health check renvoie 503 :** `/api/v1/health` requiert à la fois la base de données et Redis. Vérifiez `REDIS_HOST` sur la révision (Tâche 2) avant de suspecter la base de données.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Le job d’initialisation a échoué :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  Si vous avez fourni `initialization_jobs` sans `db-init`, la configuration de la base de données ne s'exécute plus.
- **Service frère injoignable (`404` de l'intérieur) :** `additional_services` sont réservés à un usage interne et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5).
- **Incompatibilité de mot de passe Redis :** définir `redis_auth` face au Redis partagé sans mot de passe empêche les nouvelles révisions de devenir prêtes (Lab 21).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` (répondu par le frontal) ou `/` (une redirection 301) ; utilisez `/api/v1/health` (Lab 14). Aucun test de disponibilité du tout : le service passe à l'échelle à zéro.
- **Données manquantes après un redémarrage :** les données de Ghostfolio résident dans Cloud SQL, et non sur un volume monté ; assurez-vous d'être sur le même déploiement et la même base de données (Lab 12) avant de suspecter le stockage.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Le plan échoue sur IAP, la barrière (fence), Redis ou une combinaison de fonctionnalités :** lisez le message — ces gardes s'exécutent avant toute modification (labs 5, 2, 10 et 21).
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
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 9 | Fichiers locaux `01-create.sql` / `02-insert.sql` (les copies du bucket partent avec le bucket) | supprimer localement |
| Lab 10 | Enregistrement A DNS pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes spécifiques à Ghostfolio pour les tâches 3 à 6 {#ghostfolio-specific-notes-for-tasks-36}

- **Mise à niveau de Ghostfolio.** Éinglez `application_version` sur un tag de version (lab 3). L'image est reconstruite à partir de ce tag et son script de démarrage applique les migrations Prisma au premier démarrage de la nouvelle révision. Effectuez d'abord une sauvegarde (lab 7) : une migration ne peut pas être annulée par un retour arrière (rollback) de la révision.
- **Les deux secrets Ghostfolio ne sont pas destinés à la rotation.** `ACCESS_TOKEN_SALT` hache chaque jeton de sécurité et `JWT_SECRET_KEY` signe les sessions (tâche 2, étape 4).
- **La révision ne devient jamais prête.** Lisez d'abord les logs de la révision. Le point d'entrée affiche l'hôte de la base de données, l'hôte Redis et le port qu'il utilise (`[cloud-entrypoint] Ghostfolio config:`). Un hôte Redis vide ou erroné, ou un mot de passe Redis incorrect, maintient `/api/v1/health` à 503 (lab 21). Une erreur Prisma mentionnant un certificat signifie que `DATABASE_URL` a perdu son `sslmode=no-verify`, ce qui ne se produit que si vous avez remplacé le point d'entrée de l'image (conservez `container_image_source = "custom"`, lab 4). Un démarrage lent après une mise à niveau peut nécessiter une sonde de démarrage (startup probe) plus large (lab 14).
- **Un jeton de sécurité perdu ne peut pas être récupéré** par un opérateur depuis Cloud SQL : seul son hachage est stocké. Conservez en lieu sûr le jeton de chaque utilisateur.
- **Suppression (Tear-down).** La suppression du déploiement supprime la base de données Ghostfolio — tous les comptes, avoirs et activités. Effectuez d'abord un export (lab 7) et conservez-le avec la valeur `ACCESS_TOKEN_SALT` correspondante si vous prévoyez de le restaurer ailleurs. Le Redis du serveur NFS partagé appartient à `Services_GCP` et n'est pas supprimé.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement (par ex. 100). |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque cette option est activée (true), le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez-la sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**adresse IP privée** de l'instance, et non du chemin du socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR au sein du pod, ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas acheminer, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée/ingress) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) sur nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `application_database_name` | `"crappdb"` | Yes | **Inerte.** La base de données est toujours nommée d'après `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inerte.** L'utilisateur est toujours nommé d'après `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Champ de description du socle ; ce module utilise `description` (lab 3) à la place. **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Champ du nom d'affichage du socle ; ce module utilise `display_name` (lab 3) à la place. **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit `gs://gcs-$SERVICE-backups/<file>` lui-même. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire ; ce module dimensionne le conteneur à partir de `cpu_limit` et `memory_limit` (lab 4) à la place. **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin de l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisioners qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de bloquer jusqu'au timeout externe du build. Définissez-le au moins sur les durées de timeout des tâches propres au job (max_retries + 1), plus une marge. **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les hooks post-installation écrivent des valeurs dans SM. Laissez vide en cas de déploiement autonome. **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et database_type défini sur MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant de les activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lorsqu'il est appelé depuis un module wrapper, et non directement à partir de cette variable. La définition de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. **Non transmis par ce wrapper ; sa modification ne change rien ici.** |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. **Non transmis par ce wrapper ; modifier cette valeur ne change rien ici.** |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est déduite de la configuration du module d'application (local.selected_module.postgres_extensions) lorsqu'il est appelé depuis un module wrapper, et non de cette variable directement. Définir cette variable lors du déploiement d'App_CloudRun de manière autonome n'a aucun effet sur le déploiement. **Non transmis par ce wrapper ; modifier cette valeur ne change rien ici.** |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). **Non transmis par ce wrapper ; modifier cette valeur ne change rien ici.** |
| `sql_instance_name` | `""` | **Non** | Cibler une instance spécifique au lieu d'utiliser la découverte. **Non transmis par ce wrapper ; modifier cette valeur ne change rien ici.** |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Ghostfolio sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Épingler `application_version` et tracer la nouvelle image et révision qu'elle produit |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le CPU/la mémoire, supprimer les démarrages à froid, déterminer si Ghostfolio a besoin de CPU entre les requêtes, et répartir le trafic entre les révisions |
| Lab 5 — Trafic entrant, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer la connexion Google en amont de Ghostfolio |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et identifier le fichier réellement lu lors d'une restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Disposer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de Ghostfolio |
| Lab 10 — Cloud Armor, domaines et Artifact Registry | Placer un équilibreur de charge HTTPS global, un WAF et un CDN en amont de Ghostfolio, sur un domaine nip.io ou personnalisé |
| Lab 11 — Cloud Storage et NFS | Ajouter un bucket et un point de montage GCS Fuse, et prouver qu'un fichier qui y est écrit survit à une nouvelle révision |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de Ghostfolio, identifier quels paramètres les nomment réellement, et exécuter une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs Cron, services additionnels et sidecars | Ajouter votre propre job d'initialisation enchaîné, un job planifié qui vérifie les réponses de Ghostfolio, et un service Cloud Run compagnon dont l'URL est injectée |
| Lab 14 — Observabilité et santé | Lire les sondes de santé base de données et Redis de Ghostfolio, créer un test de disponibilité et une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir d'où provient le Redis requis par Ghostfolio, quelles variables le transportent, et comment la configuration de `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
