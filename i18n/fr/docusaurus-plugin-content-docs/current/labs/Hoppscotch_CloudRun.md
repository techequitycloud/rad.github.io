---
title: "Hoppscotch on Cloud Run — Guide de lab"
description: "Lab pratique : déployez Hoppscotch sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Hoppscotch_CloudRun.md @ ce7fdd13 sha256:05431b38bfd9 -->

# Hoppscotch sur Cloud Run — Guide de lab {#hoppscotch-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Hoppscotch_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1–2) environ 20 à 30 minutes, dont l'essentiel en attente du premier
déploiement et de son build d'image ; chaque lab de fonctionnalité 5 à 40 minutes ; l'ensemble du lab de bout en bout environ 6 à 7 heures.

Hoppscotch est un outil de développement d'API open source — un client basé sur le navigateur pour composer et
envoyer des requêtes REST, GraphQL et WebSocket. Le module **Hoppscotch on Cloud Run** déploie
**uniquement le front-end web Hoppscotch** : une image personnalisée légère construite par Cloud Build à partir
de `Hoppscotch_Common/scripts/Dockerfile`, qui n'est autre que
`FROM hoppscotch/hoppscotch-frontend:<HOPPSCOTCH_VERSION>` plus `EXPOSE 3000`, exécutée en tant que service Cloud Run
v2 (gen2) sur le port 3000. Il n'y a **pas de backend Hoppscotch, pas de tableau de bord d'administration, pas
de base de données, pas de Redis, pas de secret et pas de job d'initialisation**. L'image tout-en-un `hoppscotch/hoppscotch`
n'est délibérément pas utilisée : elle regroupe le backend NestJS, qui nécessite une base de données
(`Hoppscotch_Common/scripts/Dockerfile`).

En pratique, cela signifie que :

- **La composition et l'envoi de requêtes fonctionnent tels qu'ils sont déployés** — tout s'exécute dans votre navigateur.
  Les collections, les environnements et l'historique sont conservés dans le stockage propre du navigateur, ils appartiennent donc
  à ce navigateur et non au déploiement.
- **Les fonctionnalités du backend ne fonctionnent pas** : connexion, espaces de travail d'équipe, synchronisation de l'historique et codes courts. Sans backend, la console du navigateur journalise une erreur de connexion au backend ; c'est le comportement attendu.
- **Le front-end pointe vers lui-même.** La configuration Hoppscotch définit quatre variables `VITE_*`
  à partir de l'URL du service lui-même — `VITE_BASE_URL`, `VITE_BACKEND_API_URL` (`…/v1`),
  `VITE_BACKEND_GQL_URL` (`…/graphql`) et `VITE_BACKEND_WS_URL` (`wss://…/graphql`). Cloud Run
  ne développe jamais les références `$(VAR)`, le wrapper calcule donc l'URL lui-même sous la forme
  `https://<service>-<project-number>.<region>.run.app`. Sans cela, l'application se replie sur
  le cloud propre de Hoppscotch (`api.hoppscotch.io`) et maintient une connexion WebSocket de reconnexion ouverte vers celui-ci.

Il s'agit d'un wrapper léger : les éléments spécifiques à Hoppscotch (le build, le port 3000, les valeurs `VITE_*`,
les sondes sur `/`) proviennent de la configuration d'application Hoppscotch partagée, et tout le reste
— mise en réseau, stockage, jobs, sécurité et surveillance — provient du socle App_CloudRun.

> **Hoppscotch n'a pas de connexion dans ce déploiement.** Quiconque peut atteindre l'URL peut l'utiliser. La
> valeur par défaut `ingress_settings = "all"` le rend public. Les requêtes sont envoyées depuis le navigateur du visiteur lui-même
> et non depuis Cloud Run, le service n'est donc pas un proxy ouvert — mais utilisez la connexion Google
> (Lab 5) si seule votre équipe doit y accéder.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non
les tests d'API. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1–2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, notamment
  en vous assurant que le front-end communique avec sa propre origine et non avec le cloud de Hoppscotch. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés
  dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → annuler. Les groupes de sauvegarde, de SQL personnalisé et de base de données n'ont rien à faire car il n'y a pas de base de données ; leurs labs expliquent pourquoi.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (Tâches 3–6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements précédents de ce
catalogue. Chaque étape n'a pas été relancée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code
  de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Hoppscotch avec les valeurs par défaut, l'ouvrir, prouver qu'il communique avec sa propre origine et trouver chaque ressource qu'il a créée | 20–30 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Hoppscotch sous son propre compte de service au lieu de celui partagé par le locataire | 20–25 min | Non | Pare-feu uniquement : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, incrémenter `application_version` et tracer la nouvelle image et la révision qu'elle produit | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le processeur/la mémoire, supprimer les démarrages à froid, exécuter plusieurs instances et répartir le trafic entre les révisions | 30–40 min | Oui (instance toujours active) | Aucune |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut atteindre l'URL `run.app` et placer la connexion Google devant une application qui n'a pas sa propre authentification | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et Secret Manager, observer le déplacement automatique d'une variable nommée selon le format d'un secret vers Secret Manager, et libeller/annoter le service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Comprendre pourquoi la sauvegarde de la base de données n'a rien à sauvegarder ici, et ce que sont réellement les données Hoppscotch d'un utilisateur | 10 min | Non | Aucune |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer l'autorisation binaire (Binary Authorization) et relire la politique ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Comprendre pourquoi les scripts SQL personnalisés n'ont rien à exécuter sur Hoppscotch, qui n'a pas de base de données | 5–10 min | Non | Aucune |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Placer un équilibreur de charge HTTPS global, Cloud Armor WAF et CDN devant le service, et observer le blocage d'une sonde XSS | 30–40 min | **Oui** (équilibreur de charge, politique) | Aucune (domaine personnalisé optionnel : nécessite DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Activer Cloud Storage, ajouter un bucket et un point de montage GCS Fuse, et voir pourquoi Hoppscotch lui-même n'a besoin de ni l'un ni l'autre | 25 min | Faible | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » de Hoppscotch et les paramètres de base de données résiduels | 10 min | Non | Aucune |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation et un job planifié qui vérifie le service | 25 min | Faible | Aucune |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Lire les sondes de Hoppscotch, ajouter un test de disponibilité et une alerte personnalisée | 20 min | Faible | Aucune |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte, et comment la configuration de `redis_auth` les modifie | 15 min | Non | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Hoppscotch depuis la plateforme RAD, l'ouvrir et localiser chaque ressource qu'il provisionne.
- Expliquer ce que ce déploiement exclusivement front-end peut et ne peut pas faire, et prouver qu'il communique avec sa propre origine plutôt qu'avec le cloud de Hoppscotch.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, l'Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par vous par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris l'ensemble des labs thématiques — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- Un navigateur moderne, pour utiliser Hoppscotch et surveiller son trafic réseau (outils de développement).

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

La Tâche 1 ajoute `SERVICE` et `SERVICE_URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Mise à jour en mode avancé.** Sur la page **Deployments**, ouvrez votre déploiement, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez les entrées indiquées par le lab et validez. La mise à jour exécute le même pipeline plan/apply que le premier déploiement, avec des journaux en temps réel. Les extraits HCL de chaque lab indiquent les *valeurs* à saisir dans le formulaire ; les noms de champs correspondent aux noms de variables.
- **Sécurité des mises à jour.** Les champs signalés comme compatibles avec les mises à jour (colonne **Update-safe** dans le tableau des paramètres de chaque lab) peuvent être modifiés sur un déploiement en cours d'exécution. La modification d'un champ **non signalé** déclenche un avertissement indiquant que le changement risque de détruire ou de remplacer des ressources (par exemple, un bucket, le mot de passe de la base de données ou l'équilibreur de charge). Lisez l'étape *Step 2 — Apply* du lab avant de confirmer. Lorsque l'option **Enforce Update Safe** du déploiement est activée, les champs non signalés sont en lecture seule et le lab ne peut pas être exécuté tant qu'elle n'est pas désactivée.
- **Le rejet lors de la phase de plan est attendu et instructif.** Plusieurs labs vous demandent de soumettre intentionnellement une combinaison invalide (CDN sans Cloud Armor, IAP sans utilisateurs). La mise à jour échoue lors du *plan* avec une erreur nommant la variable et rien n'est modifié : c'est le mécanisme de protection qui fonctionne.
- **Un lab à la fois.** Appliquez, vérifiez, puis effectuez un **Revert** avant de commencer le lab suivant, à moins qu'un lab n'indique qu'un autre s'appuie sur lui. Une liste que vous transmettez (jobs, buckets, volumes) remplace la liste présente dans le formulaire. Pensez donc à répéter vos propres entrées précédentes ainsi que les valeurs par défaut du formulaire. Les jobs et volumes intégrés du module restent présents, sauf si vous attribuez le même nom à une nouvelle entrée.
- **Vérifier en relisant l'objet déployé.** Une application (apply) réussie (verte) prouve uniquement que Terraform s'est terminé. Chaque étape de vérification (*Verify*) lit le service, le job, le bucket, le secret ou la politique en direct, ou teste l'endpoint. Des tests de groupe sur ce module ont révélé que plusieurs paramètres s'étaient appliqués correctement sans aucun effet ; la relecture est le seul signal fiable.
- **Les variables du Groupe 0 ne s'affichent jamais dans le formulaire** : elles sont définies par la plateforme ou par un module conteneur. Voir l'[Annexe](#appendix--group-0-platform-wiring-variables).

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Hoppscotch (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistante conversationnelle** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme compile l'image légère de Hoppscotch avec Cloud Build (`FROM
   hoppscotch/hoppscotch-frontend:latest`), la pousse vers l'Artifact Registry partagé et démarre le service. Il n'y a pas de base de données, pas de secret et pas de job d'initialisation, de sorte que l'essentiel du temps correspond au build. *Non chronométré lors de l'exécution de référence.*

3. Une fois l'opération terminée, découvrez le service à l'aide d'un filtre agnostique vis-à-vis du nom :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~hoppscotch" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

La baseline avec les valeurs par défaut : 1 vCPU / 512 Mio, passage à l'échelle à zéro (`min_instance_count = 0`), jusqu'à trois instances (`max_instance_count = 3` — sans risque, car le front-end ne conserve aucun état partagé), facturation du processeur basée sur les requêtes, gen2, délai d'attente des requêtes de 60 secondes, pas de base de données (`database_type = "NONE"`, `enable_cloudsql_volume = false`, tous deux figés par la configuration de Hoppscotch), pas de NFS, Redis désactivé, `create_cloud_storage = false` et sondes HTTP sur `/`. Le seul bucket est `gcs-$SERVICE-backups`, que le socle crée toujours ; rien n'y écrit ici.

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées (par ex. 'my-project-123'). |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). Utilisée comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet : réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex. prod, dev, t1) — la limite est fixée par la contrainte de GCP sur la longueur maximale de 30 caractères des ID de compte de service. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Vérifiez que l'enveloppe de la page est servie :

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$SERVICE_URL/"
   ```

   Attendez-vous à `200`. *Le test du 08/09/2026 a enregistré une enveloppe de 5 192 octets, identique sur les deux plateformes ; la taille varie selon la version de Hoppscotch.* Un démarrage à froid après un passage à l'échelle à zéro ajoute quelques secondes.

2. Vérifiez que la page intègre sa propre URL de service. Le serveur web de l'image écrit chaque variable `VITE_*` dans le code HTML qu'il sert :

   ```bash
   curl -s "$SERVICE_URL/" | grep -c "${SERVICE_URL#https://}"     # expect 1 or more
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 VITE_
   ```

   Attendez-vous à quatre variables `VITE_*`, toutes situées sur l'hôte de votre service, celle liée aux WebSockets commençant par `wss://`. Si `grep -c` affiche `0` alors que l'environnement est correct, reportez-vous à la remarque ci-dessous concernant le service-worker.

3. Ouvrez `$SERVICE_URL` dans un navigateur. **Il n'y a pas d'assistant de configuration ni de connexion.** Envoyez une requête (celle préremplie s'adresse au service d'écho public de Hoppscotch, qui est un exemple et non une dépendance), puis ouvrez les outils de développement → **Network** et actualisez la page. Vous ne devez voir que des requêtes adressées à votre propre hôte — aucun `api.hoppscotch.io`. Les appels vers `/graphql` ou `/v1/…` sur votre propre hôte échouent ou renvoient une erreur 405, car il n'y a pas de backend ; la console affiche une erreur de connexion au backend. *Le tout enregistré lors du test sur navigateur du 08/09/2026.*

   > **Mise en garde concernant le service-worker.** Hoppscotch est une application web progressive (PWA). Un navigateur ayant déjà consulté un déploiement plus ancien à la même URL peut continuer à servir l'ancienne page mise en cache jusqu'à ce que son service worker se mette à jour. Lors du test du 08/09/2026, cela a fait passer un correctif fonctionnel pour défectueux. Désenregistrez le worker (outils de développement → **Application → Service workers**) ou utilisez une fenêtre de navigation privée.

4. Fermez l'onglet et rouvrez l'URL : votre historique de requêtes est toujours là. Ouvrez la même URL dans un autre navigateur : il n'y est pas. C'est le stockage du navigateur qui entre en jeu — le déploiement n'en conserve rien.

Ce que la baseline a provisionné, en un coup d'œil :

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # none
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"                         # none
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                             # backups only
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"                  # the image build
```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts et exécuter Hoppscotch avec son propre compte de service à moindre privilège (least privilege) au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des étiquettes · basculer l'identité d'exécution vers un compte de service dédié · lire le fonctionnement de la protection optionnelle par refus IAM (IAM-deny) et comprendre pourquoi elle nécessite un accès au niveau de l'organisation.
**Temps :** 20–25 min · **Coût :** aucun · **Prérequis / configuration externe :** la protection nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés comme destinataires des alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes sous forme de paires clé-valeur appliquées à toutes les ressources créées par ce module. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **Non** | Exécute cette application sous son PROPRE compte de service (cet ID de compte, de 6 à 30 caractères : lettres minuscules, chiffres et traits d'union) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié obtient uniquement le réseau, le rôle de client Cloud SQL et les rôles de journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application. Ainsi, il ne peut pas lire les secrets des autres applications et celles-ci ne peuvent pas lire les siens. Utilisez-le pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Basculer un déploiement en cours peut perturber une application qui dépendait des autorisations à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **Non** | Isole cette application au sein d'un projet partagé : ses secrets, ses buckets, son service et ses jobs sont étiquetés, et une règle de refus IAM (IAM deny) permet uniquement à son propre compte de service et aux fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet à ces ressources. Nécessite dedicated_service_account_id. Le déployeur doit disposer de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **Non** | Adresses e-mail des personnes autorisées à accéder aux ressources protégées de cette application lorsque fence_enabled est activé : la personne qui effectue le déploiement et les administrateurs d'urgence (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "platform" } # lowercase keys/values
dedicated_service_account_id = "hoppscotch-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Étape 2 — Appliquer {#step-2--apply}

Attendez-vous à de nouvelles liaisons IAM et à la création du compte dédié (créé lors de la première utilisation), à des canaux de notification et à trois règles d'alerte, à des modifications d'étiquettes sur les ressources existantes, ainsi qu'à une **nouvelle révision** (le compte de service fait partie du modèle de révision). Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: hoppscotch-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~hoppscotch-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Hoppscotch still serves under the new identity (it reads no secrets, database or share)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de toutes les applications du tenant ; le compte dédié est limité aux secrets de cette application spécifique, de sorte qu'il ne peut pas lire les identifiants d'une autre application.
- Hoppscotch ne possède aucun secret propre, il n'y a donc pas d'attribution par secret à lire ici. Le Lab 6 en crée un ; après cela, `gcloud secrets get-iam-policy lab-api-key --project="$PROJECT"` affichera l'autorisation du compte dédié.
- **Protection (visite guidée en lecture seule si vous n'avez pas les rôles au niveau de l'organisation).** Avec `fence_enabled = true`, le plan commence par sonder les autorisations de l'identité effectuant le déploiement ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment de la planification** avec un message indiquant le nom de la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé d'étiquette `fence-$SERVICE` liée aux ressources de l'application ainsi qu'une règle de refus bloquant tous les principals à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réassigne chaque job et le service ; effectuez cette opération lors d'une période creuse. Le vider remet Hoppscotch sur le compte partagé.
- Le compte dédié et ses rôles au niveau du projet **sont supprimés lors de la destruction** (il est lié à l'application) ; le compte partagé ne l'est pas.
- `support_users` correspond à de véritables attributions IAM sur le projet, et pas seulement à des destinataires d'e-mails.

#### Rétablir {#revert}

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Rétablir le compte crée une nouvelle révision s'exécutant sous l'identité du compte partagé ; le compte dédié est supprimé lors du apply.

---

*Vérifié le `Odoo_CloudRun`, Groupe 2 — compte dédié, étiquettes et règles d'alerte ; non réexécuté sur Hoppscotch.* Le rôle `cloudsql.client` de la liste attendue est accordé à chaque compte dédié, que l'application dispose ou non d'une base de données.

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** figer la version de Hoppscotch, tracer le changement à travers un nouveau build et une nouvelle révision, et confirmer quel nom ne doit jamais changer.

**Vous allez :** définir `application_version` sur un tag précis · observer Cloud Build reconstruire l'image légère (thin image) et déployer une nouvelle révision · relire le tag et le condensé (digest) de l'image.
**Temps :** 15–20 min · **Coût :** aucun (un build) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"hoppscotch"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules et ne contenir aucun espace. (ex. : 'hoppscotch') |
| `application_version` | `"latest"` | Oui | Tag de l'image Hoppscotch appliqué au conteneur et utilisé pour le suivi du déploiement. 'latest' se résout vers un tag hoppscotch-web connu et validé au moment du build. (ex. : 'latest', 'v1.11.86') |

**Rôle des champs présentés ici.** `application_version` devient l'argument de build `HOPPSCOTCH_VERSION`, sélectionnant ainsi le tag `hoppscotch/hoppscotch-frontend` que le Dockerfile intègre lors du build `FROM`, et il correspond également au tag de l'image construite. Le module transforme `latest` en la version fixe 2026.11.1. Un argument de build spécifique à l'application est utilisé car le socle (foundation) injecte son propre `APP_VERSION` et écraserait un argument portant ce nom. Le nom d'affichage et la description ne figurent pas sur le formulaire de ce module (groupe 0).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<an exact tag>"   # one that exists for hoppscotch/hoppscotch-frontend on Docker Hub
```

Choisissez un tag dans la liste des tags de l'image sur Docker Hub. `latest` désigne ici la version fixe 2026.11.1, de sorte que les deux méthodes permettent d'effectuer un déploiement reproductible.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mettez à jour** en mode avancé. Cloud Build reconstruit l'image légère (un build rapide — elle n'ajoute aucune couche propre) et une nouvelle révision est créée. Rien n'est détruit. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # …/hoppscotch:<your tag> (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # 200
```

*Montée de version, nouveau build et nouvelle révision vérifiés le `App_CloudRun`, Groupe 3 ; chemin de build personnalisé sur `Odoo_CloudRun` ; non réexécuté sur Hoppscotch.*

#### Pour aller plus loin {#explore-further-1}

- Définissez un tag qui n'existe pas et lancez le apply : le build échoue, l'ancienne révision continue de servir le trafic. Lisez l'erreur sous **Cloud Build → History**, puis configurez un tag valide.
- Avec `latest`, relancer le apply ne déclenche pas de nouveau build — la version n'a pas changé. Lisez plutôt le condensé (digest) en cours d'exécution (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`).

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ni `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche aucun avertissement. Ces deux éléments sont intégrés dans le nom de chaque ressource ; une modification crée un tout nouveau service doté d'une nouvelle URL, tandis que l'ancien est détruit.
- `application_name` additionné à `tenant_id` doit respecter la limite de 63 caractères pour le nommage — une vérification au moment du plan rejette les noms trop longs.
- Après une mise à niveau, les navigateurs qui ont mis en cache l'ancienne application la conserveront jusqu'à ce que le service worker se mette à jour (Tâche 2).

#### Rétablir {#revert-1}

```hcl
application_version = "latest"   # or keep the pinned tag (recommended); either triggers a build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner Hoppscotch, supprimer les démarrages à froid (cold starts), exécuter plusieurs instances et déployer en toute sécurité avec la répartition du trafic.

**Ce que vous allez faire :** modifier le CPU et la mémoire · conserver une instance chaude (warm instance) · tagger et répartir le trafic entre révisions.
**Durée :** 30 à 40 min · **Coût :** oui — `min_instance_count = 1` maintient une instance active en permanence · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Indique si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure de support sans déployer le conteneur Hoppscotch. |
| `container_image_source` | `"custom"` | **No** | Détermine la source de l'image de conteneur. Hoppscotch est fourni en tant que build CUSTOM léger (FROM hoppscotch/) qui épingle le tag de l'image via un build ARG spécifique à l'application HOPPSCOTCH_VERSION ; conservez 'custom'. (par ex. 'prebuilt' ou 'custom') |
| `container_image` | `""` | Yes | URI complète de l'image de conteneur à déployer. Laissez vide pour utiliser l'image Hoppscotch par défaut. À surcharger lors du déploiement d'une image personnalisée ou mise en miroir. (par ex. 'us-docker.pkg.dev/my-project/my-repo/hoppscotch:latest') |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée à chaque instance de conteneur. Cloud Run Gen2 avec un CPU toujours actif (always-on CPU) nécessite au moins 1 CPU ; augmentez pour un trafic plus important. (par ex. '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Limite de mémoire allouée à chaque instance de conteneur. Hoppscotch nécessite au moins 256Mi ; 512Mi est recommandé. (par ex. '512Mi', '1Gi') |
| `cpu_always_allocated` | `false` | Yes | Si défini sur true, le CPU est alloué en permanence (cpu_idle=false, facturation basée sur l'instance). Valeur par défaut : false (facturation basée sur les requêtes) : Hoppscotch est un proxy de recherche sans état (stateless) sans travail d'arrière-plan intégré, le CPU n'est donc nécessaire que lors du traitement d'une requête. |
| `execution_environment` | `"gen2"` | Yes | Génération de l'environnement d'exécution Cloud Run. Utilisez 'gen2' (recommandé) pour un démarrage plus rapide et un réseau amélioré. |
| `timeout_seconds` | `60` | Yes | Durée maximale en secondes autorisée par Cloud Run pour qu'une requête unique se termine avant de renvoyer un délai d'expiration (timeout) 504. Plage valide : 0 à 3600. (par ex. 60) |
| `max_instance_count` | `3` | Yes | Nombre maximal d'instances Cloud Run à déployer. Sert de plafond de coûts et limite la capacité de recherche simultanée. (par ex. 3, 10) |
| `service_annotations` | `{}` | Yes | Annotations personnalisées appliquées à la ressource du service Cloud Run. |
| `service_labels` | `{}` | Yes | Libellés (labels) personnalisés appliqués à la ressource du service Cloud Run. |
| `enable_image_mirroring` | `true` | Yes | Met en miroir l'image du conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `traffic_split` | `[]` | Yes | Définit l'attribution du trafic entre les révisions Cloud Run pour les déploiements canari (canary) ou bleu-vert (blue-green). Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la dernière révision. |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2 en clair (cleartext). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. Non utilisé par Hoppscotch. |
| `min_instance_count` | `0` | Yes | Instances maintenues chaudes. `0` = mise à l'échelle à zéro. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
min_instance_count  = 1          # no cold starts
max_instance_count  = 5
timeout_seconds     = 120
service_labels      = { tier = "api-client" }
service_annotations = { "lab/owner" = "<your-email>" }
```

**Ce que font les champs spécifiques à Hoppscotch ici.** `cpu_limit`, `memory_limit`,
`min_instance_count` et `max_instance_count` sont transmis à la configuration de Hoppscotch et
deviennent les limites et les bornes de mise à l'échelle de la révision (`max_instance_count` est également réappliqué par le
wrapper). Le serveur sert uniquement des fichiers statiques et le shell de la page, les valeurs par défaut sont donc amples ; le
travail s'effectue dans le navigateur. Plusieurs instances sont sans danger — aucune ne détient d'état. `container_image_source`
doit rester `custom` : la configuration de Hoppscotch construit toujours sa propre image. `container_image`
et `cloudsql_volume_mount_path` n'ont aucun effet ici. `cpu_always_allocated = false` est correct —
il n'y a pas de travail en arrière-plan.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et à **une nouvelle révision**. Environ 2 à 4 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|timeoutSeconds|tier:|lab/owner"
```

Attendu : `memory: 1Gi`, `minScale: '1'`, `maxScale: '5'`, `timeoutSeconds: 120`, votre libellé et
votre annotation. *`min_instance_count = 1` → `minScale = 1` a été mesuré sur ce module le 08-09-2026 ; les autres champs d'exécution ont été vérifiés le `Odoo_CloudRun`, Groupe 4.*

#### Pour aller plus loin {#explore-further-2}

- **Répartition du trafic / déploiement canari (traffic splitting / canary).** Listez les révisions, puis envoyez 10 % vers la plus récente et conservez 90 % sur
  la précédente, avec un tag stable pour chacune :

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Vérifiez avec `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`. Chaque
  tag obtient sa propre URL (`https://canary---...run.app`), mais la page servie à cette adresse pointe toujours
  ses URL `VITE_*` vers l'URL principale du service. Les entrées dont la somme n'est pas égale à 100 font échouer le plan.
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `container_port` n'est pas présent dans le formulaire et doit rester 3000 — le serveur du front-end y écoute.
- `min_instance_count = 1` est ce qui rend le test de disponibilité (uptime check) du Lab 14 possible ; le rétablir à 0
  le supprime.

#### Rétablir {#revert-2}

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 0
max_instance_count  = 3
timeout_seconds     = 60
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et arrête la facturation toujours active (always-on).

---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Hoppscotch et exiger une
> connexion Google avant que quiconque ne puisse l'utiliser — la seule connexion qu'il possédera.

**Ce que vous allez faire :** restreindre l'entrée (ingress) et observer l'erreur 404 distincte · choisir un mode de sortie (egress) · lire (ou
appliquer) l'IAP et voir les garde-fous au moment du plan.
**Durée :** 15 min (entrée/sortie) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration
externe :** IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la
console Cloud (APIs & Services → Écran de consentement OAuth) — gcloud ne peut plus en créer un sur les
nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Contrôle quelles sources de trafic peuvent atteindre le service Cloud Run. Utilisez 'all' pour l'Internet public, 'internal' pour VPC uniquement, ou 'internal-and-cloud-load-balancing' lorsqu'il est placé derrière un équilibreur de charge (load balancer). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Contrôle quel trafic sortant est acheminé via le réseau VPC. Utilisez 'ALL_TRAFFIC' ou 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **No** | Active Identity-Aware Proxy pour exiger une authentification par identité Google avant d'accéder à Hoppscotch. Recommandé pour les déploiements internes ou réservés à une organisation. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels ou comptes de service autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est à true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Groupes Google autorisés à accéder via IAP. S'applique uniquement lorsque enable_iap est à true. (par ex., ['group:engineering@example.com']) |

#### Étape 1 — Configurer {#step-1--configure-3}

Commencez par l'entrée (ingress, sans configuration externe) :

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Mise à jour sur place, environ 2 minutes. Pas de nouvelle base de données ni de modifications de stockage.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Définissez ensuite `ingress_settings = "all"` à nouveau et confirmez que `/` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérifiez : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  renvoie désormais **403**, tandis qu'un navigateur connecté en tant d'utilisateur autorisé accède à Hoppscotch.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique
  l'agent de service IAP comme invocateur (invoker) et aucun `allUsers`.
- **Garde-fous, sans marque :** définissez `enable_iap = true` sans utilisateurs, ou dans un projet sans
  écran de consentement. Le plan échoue avant que quoi que ce soit ne change. C'est délibéré : l'activation d'IAP
  supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur laisserait Hoppscotch accessible par
  personne.
- `vpc_egress_setting = "ALL_TRAFFIC"` ne change presque rien pour Hoppscotch : le serveur ne fait aucun
  appel sortant, et les requêtes API que vous composez sont envoyées par votre **navigateur**, et non par Cloud
  Run, de sorte qu'elles n'utilisent jamais le VPC ou Cloud NAT. Vérifiez que le service sert toujours un code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = entrée interne ;
  la page `Error 404 (Not Found)!!1` de Google = permission d'invocation manquante ; toute autre réponse provient
  de Hoppscotch lui-même.
- IAP et Cloud CDN s'excluent mutuellement — ne combinez pas IAP avec le composant `enable_cdn` du Lab 10.
- IAP est le **seul** moyen de connexion pour ce Hoppscotch — il n'a pas de connexion propre ici.
- Étant donné que les requêtes sont envoyées par le navigateur, IAP ne permet pas à Hoppscotch d'atteindre les API à l'intérieur de votre
  VPC ; il contrôle uniquement qui peut charger l'application.

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation d'IAP rétablit la liaison d'invocation publique (public invoker binding).

---

*Vérifié sur `Odoo_CloudRun`, Groupe 5 — erreur 404 d'entrée interne et protections au moment du plan IAP ; non réexécuté sur Hoppscotch.*

---

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre correctement la configuration et les identifiants au conteneur, et voir le module protéger un identifiant placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion en secret d'une variable en clair portant un nom d'identifiant · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement supplémentaires en texte brut injectées dans la révision Cloud Run au moment de l'exécution. Utilisez ceci pour injecter des surcharges Hoppscotch supplémentaires (par ex., &#123; PORT = "3000" }). |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager (par ex., &#123; EXTRA_SECRET = "my-hoppscotch-secret" }). |
| `protect_sensitive_environment_variables` | `true` | Yes | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, etc.) dans Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. Permet à la réplication globale de Secret Manager de se terminer. Plage valide : 0–300. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager (par ex., '2592000s' pour 30 jours). |
| `enable_auto_password_rotation` | `false` | Yes | Déploie un job de rotation automatique des mots de passe. Ne s'applique pas à Hoppscotch — laissez à false. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après un événement de rotation de secret avant de redémarrer le service (par ex., 90). |

#### Étape 1 — Configurer {#step-1--configure-4}

Créez le secret que le service va référencer (un réplica géré par l'utilisateur dans votre région, ce qui satisfait les stratégies d'organisation restreignant l'emplacement) :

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

La valeur de `LAB_PASSWORD` n'apparaît plus nulle part dans la description du service — seule une référence de secret y figure —, pourtant le conteneur voit toujours `LAB_PASSWORD=not-a-real-secret`. Hoppscotch ignore ces variables ; elles servent uniquement à démontrer la transmission. **N'ajoutez pas vos propres variables `VITE_*` en espérant qu'elles restent privées** : le serveur web de l'image copie chaque variable `VITE_*` dans la page qu'il sert à n'importe quel visiteur. *Vérifié sur `App_CloudRun`, Group 6 ; non réexécuté sur Hoppscotch.*

#### Pour aller plus loin {#explore-further-4}

- Référencez un secret qui n'existe pas (`{ MISSING = "no-such-secret" }`) et lisez l'échec : les secrets référencés doivent exister avant le déploiement.
- Modifiez `secret_rotation_period` en `"604800s"` (7 jours) et vérifiez `gcloud secrets describe "${SERVICE}-env-lab-password" --project="$PROJECT" --format="yaml(rotation,topics)"` (utilisez le nom affiché par la commande de listage ci-dessus). Essayez `"604800"` sans le `s` pour voir la vérification du format au moment du plan.
- Nommez une variable `SMTP_PASSWORD_SECRET_NAME` : les noms tels que `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` et `*_PUBLIC_KEY` sont délibérément laissés en texte brut.

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` provoque l'échec de l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à une rotation.

#### Rétablir {#revert-4}

Définissez `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30` et lancez un apply. Supprimez ensuite le secret que vous avez créé vous-même : `gcloud secrets delete lab-api-key --project="$PROJECT"`. Le secret `LAB_PASSWORD` créé par le module est supprimé par l'apply.

---

**`enable_auto_password_rotation` et `rotation_propagation_delay_sec` n'ont aucun effet sur Hoppscotch.**
Ils effectuent la rotation du mot de passe de la **base de données** de l'application, or il n'y a pas de base de données. Sur un module qui transmet son type de base de données, le socle refuse `enable_auto_password_rotation = true` au moment du plan.
**Ce wrapper ne transmet pas `database_type`**, de sorte que la protection du socle observe sa propre valeur par défaut (`POSTGRES`) et laisse passer le paramètre ; le job de rotation, le répartiteur et le déclencheur sont alors ignorés car aucune instance Cloud SQL n'est découverte pour une application `NONE`. Le résultat est un apply réussi qui ne crée rien — laissez-le à `false`. *Code uniquement (`App_CloudRun/validation.tf`, `App_CloudRun/secrets.tf`).*

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre pourquoi la sauvegarde de base de données du socle n'a rien à sauvegarder sur ce module, et où résident réellement les données d'un utilisateur Hoppscotch.

**Vous allez :** confirmer qu'aucun job d'export n'existe · constater que `backup_retention_days` n'a rien à traiter · voir ce qu'une demande d'import fait ici · exporter vos propres collections depuis le navigateur.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression cron pour les jobs de sauvegarde automatisés. Hoppscotch est sans état (stateless) ; ce planning ne s'applique que si les sauvegardes sont configurées séparément (par ex., '0 2 * * *'). |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'import unique pendant le déploiement. Généralement non utilisé pour Hoppscotch. |
| `backup_source` | `"gcs"` | **No** | Système source pour l'import de sauvegarde. Utilisez 'gcs' ou 'gdrive'. |
| `backup_uri` | `""` | **No** | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID du fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer (par ex., 'sql', 'tar', 'gz'). |

**Ce qui s'applique ici.** Le job d'export du socle, son planning et l'import fonctionnent sur une base de données Cloud SQL ou, pour un site sans base de données, sur son dossier situé sur le disque partagé et ses buckets. Hoppscotch ne dispose d'aucun de ces éléments : sa configuration fixe `database_type = "NONE"`, et il n'y a pas de montage NFS ni de bucket propre, de sorte qu'aucune instance n'est découverte et qu'aucun job ou planificateur `db-export` ou `files-export` n'est créé ; `backup_schedule` ne modifie rien. Le bucket de sauvegardes `gcs-$SERVICE-backups` est tout de même créé, et `backup_retention_days` n'a rien à traiter : il ne s'agit pas d'une règle de cycle de vie du bucket, mais de la durée après laquelle un job de sauvegarde supprime ses propres archives, et ce site ne comporte aucun job de sauvegarde. `backup_source`, `backup_file` et `backup_format` sont lus uniquement par un import.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Ce site ne comporte aucun job de sauvegarde, la valeur n'a donc rien à traiter ; le service n'est pas modifié. Environ 1 minute.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-db-export"   # none
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # none
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

*La configuration « sans base de données » est avérée sur `App_CloudRun` ; aucun job `db-export` n'a été observé sur la référence sans base de données `Homepage_CloudRun`.*

**`enable_backup_import = true` n'est pas refusé ici.** La protection au moment du plan du socle (*"needs something to restore into: this site has no database …"*) lit le paramètre `database_type` du wrapper, que ce module ne transmet pas. Le mécanisme de protection voit donc la valeur par défaut `POSTGRES` et laisse passer l'opération. Le job d'import est ensuite ignoré car il n'y a pas d'instance, l'apply se solde donc par un succès sans rien importer. *Code uniquement.*

**Sauvegardez ce qu'un utilisateur possède réellement.** Les collections et environnements de chaque utilisateur résident dans son propre navigateur. Dans Hoppscotch, utilisez l'option d'exportation sur les panneaux **Collections** et **Environnements** pour les enregistrer au format JSON, puis importez-les dans un autre navigateur. *Comportement du produit Hoppscotch, non testé ici.*

#### Points de vigilance {#watch-out-for-5}

- L'effacement des données du site dans le navigateur, ou l'utilisation d'un autre navigateur ou appareil, se traduit par un espace de travail vide. Il n'y a pas de copie sur le serveur à restaurer.

#### Rétablir {#revert-5}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD et intégration GitHub (Groupe 8) {#lab-8--cicd--github-integration-group-8}

> **Objectif :** activer Binary Authorization pour le service, observer ses actions et ce qu'il ne fait pas, et comprendre (ou exécuter) le pipeline de build piloté par GitHub et de promotion via Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre depuis le service et ses équivalents · observer une protection au moment du plan sur les options de Cloud Deploy · *(externe)* connecter un dépôt GitHub et lancer un build sur push · *(externe)* promouvoir une release de dev vers staging puis prod.
**Durée :** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Coût :** aucun (les environnements de Cloud Deploy ajoutent des services) · **Prérequis / configuration externe :** **[Configuration externe requise]** pour CI/CD uniquement — un dépôt GitHub que vous contrôlez et soit un Personal Access Token (portées `repo`, `admin:repo_hook`), soit une installation de la Cloud Build GitHub App. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour des builds et déploiements automatisés sur push de code. Nécessite github_repository_url et une authentification. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. (ex. 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (Personal Access Token) utilisé pour authentifier Cloud Build. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de la Cloud Build GitHub App. Alternative à github_token pour les dépôts d'organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. Contrôle les branches, les chemins de fichiers et les variables de substitution. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Cloud Deploy géré avec des étapes de promotion. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter toutes les images. Les images sont refusées uniquement lorsque la politique l'exige via des attestations. La politique appartient à l'ensemble du projet et se définit dans Services_GCP (binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-6}

Binary Authorization (aucune configuration externe) :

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

**Update**. `enable_binary_authorization` n'est pas update-safe : le service est mis à jour avec une référence de politique Binary Authorization et l'image est signée (~5 min). La CI/CD ajoute la connexion, le lien vers le dépôt et le déclencheur (~3 min).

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

Attendez-vous à un déclencheur dont le nom contient votre tenant et le nom de votre application, ainsi qu'un nouveau build (et une nouvelle révision) pour chaque push sur la branche. *Vérifié le `App_CloudRun`, Groupe 8 ; non rejoué sur Hoppscotch.* Le build de Hoppscotch se résume à un unique `FROM`, un déclencheur n'est donc utile que si votre dépôt héberge votre propre Dockerfile à cet effet.

#### Pour aller plus loin {#explore-further-5}

- **Protections (Guard rails).** Soumettez `cicd_enable_cloud_deploy = true` seul, puis `enable_cloud_deploy = true` sans `enable_cicd_trigger` : les deux échouent au moment du plan avec un message explicite.
- **Cloud Deploy** *(externe)* : une fois le déclencheur opérationnel, définissez `enable_cloud_deploy = true` et `cicd_enable_cloud_deploy = true`. Inspectez `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` ainsi que les services des environnements `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. La promotion vers `prod` attend une approbation (`require_approval = true`).

#### Points de vigilance {#watch-out-for-6}

- **Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations ; cela se configure dans `Services_GCP` (`binauthz_evaluation_mode`) et s'applique à l'ensemble du projet, retours arrière compris.
- Cloud Deploy constitue un **second chemin de code** : chaque étape dispose de son propre service, de sa propre base de données et de ses propres jobs. Un déploiement pré-construit Cloud Deploy met en miroir son image à la manière du chemin direct.
- Le jeton GitHub n'est requis que pour la première connexion ; il est ensuite conservé dans Secret Manager.

#### Rétablir {#revert-6}

Définissez `enable_binary_authorization = false` (ainsi que `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` si vous les aviez configurés). Le service supprime sa référence de politique ; le déclencheur et le pipeline sont retirés. L'attestateur et la clé de signature appartiennent à l'ensemble du projet et ne sont pas supprimés.

---

### Lab 9 — Initialisation personnalisée et SQL (Groupe 9) {#lab-9--custom-initialisation--sql-group-9}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données, et observer le comportement du module lorsque vous les activez malgré tout.

**Vous allez :** activer la fonctionnalité sur un bucket · relire ce qui a été créé · observer l'action des deux champs NFS de ce groupe.
**Durée :** 5 à 10 min · **Coût :** aucun · **Prérequis / configuration externe :** n'importe quel nom de bucket que vous contrôlez (par exemple le bucket de sauvegardes).

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un bucket GCS. Ne s'applique pas à Hoppscotch (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. Ne s'applique pas à Hoppscotch. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin au sein du bucket GCS pour les scripts SQL. Ne s'applique pas à Hoppscotch. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur root. Ne s'applique pas à Hoppscotch. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Hoppscotch n'en a pas.

`nfs_instance_name` et `nfs_instance_base_name` se trouvent dans ce groupe sur le formulaire mais relèvent de NFS
(Lab 11) : ils permettent de choisir quel serveur NFS utiliser, ou d'en nommer un que le module créerait, et ne sont lus
que lorsque `enable_nfs = true`. Hoppscotch ne conserve aucun fichier, vous pouvez donc les ignorer.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-backups"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Sur un module qui transmet son type de base de données, le plan échouerait avec le message *"enable_custom_sql_scripts = true
requires database_type to be set to a valid database engine (not "NONE")."* Ce wrapper ne
transmet pas `database_type`, la vérification passe donc. Le job d'exécution de script est ignoré (pas d'instance de base de données), mais l'autorisation de lecture sur le bucket ne l'est pas : l'apply attribue au compte de service
`roles/storage.objectViewer` sur le bucket que vous avez nommé. *Code uniquement (`App_CloudRun/validation.tf`,
`App_CloudRun/iam.tf`, `App_CloudRun/jobs.tf`).*

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" --format="value(metadata.name)"   # no sql job
gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-backups" \
  --format="table(bindings.role,bindings.members)" | grep -i objectViewer
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # 200, unchanged
```

#### Rétablir {#revert-7}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Le retour arrière supprime l'autorisation sur le bucket.

---

### Lab 10 — Cloud Armor et CDN (Groupe 10) {#lab-10--cloud-armor--cdn-group-10}

> **Objectif :** placer un équilibreur de charge HTTPS mondial (Global HTTPS Load Balancer) doté d'un WAF Cloud Armor et d'un CDN en amont du service, et prouver que le WAF bloque les attaques.

**Vous allez :** voir la protection CDN-sans-Armor se déclencher · provisionner l'équilibreur de charge, la règle et un certificat nip.io sans configuration · confirmer que la règle est attachée et que le CDN est actif · voir une sonde XSS se transformer en 403 · voir l'URL directe `run.app` fermée.
**Temps :** 30 à 40 min (l'émission du certificat prend 10 à 30 min) · **Coût :** **oui** — les règles de transfert, une IP globale et la règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun ; un domaine personnalisé est optionnel et nécessite le contrôle du DNS.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS mondial. Recommandé pour protéger Hoppscotch contre les abus ou les attaques DDoS. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées à contourner les restrictions réseau pour l'accès administratif. |
| `application_domains` | `[]` | Oui | Noms de domaine personnalisés pour l'équilibreur de charge Cloud Armor. Utilisé uniquement lorsque enable_cloud_armor a la valeur true (par ex., ['search.example.com']). |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS mondial. Utilisé uniquement lorsque enable_cloud_armor a la valeur true. |

#### Étape 1 — Configurer {#step-1--configure-8}

1. *(Vérification de la protection.)* Soumettez `enable_cdn = true` seul : le plan échoue — il n'y a pas d'équilibreur de charge auquel attacher le CDN.
2. Définissez :

```hcl
enable_cloud_armor = true
enable_cdn         = true
admin_ip_ranges    = ["203.0.113.0/24"]   # a SPECIFIC trusted range (documentation range here) — never 0.0.0.0/0
# application_domains = ["app.<your-domain>"]   # optional: then add a DNS A record to the LB IP
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Crée environ 17 ressources (~5 à 8 min). Les règles d'entrée (ingress) du service changent, l'URL `run.app` se ferme donc.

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
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"        # expect 200 (the Hoppscotch page shell)
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Testez ensuite le WAF. Prévoyez **5 à 10 minutes après l'apply** pour que les règles prennent effet :

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                        # expect 200
```

Un code 200 via l'équilibreur de charge prouve la chaîne LB → Cloud Armor → NEG sans serveur → Cloud Run. Les sondes de santé backend ne sont pas prises en charge pour les NEG sans serveur, la réponse HTTP constitue donc le seul signal.

**L'application est toujours connectée à l'URL `run.app`, qui est désormais fermée.** Les URL `VITE_*` sont calculées à partir de l'adresse `run.app`, et non de l'hôte de l'équilibreur de charge, et aucun paramètre d'entrée du module ne les modifie. Hoppscotch n'effectue aucun appel backend qui fonctionne dans ce déploiement, l'envoi de requêtes n'est donc pas affecté, mais les URL affichées par la page sont désormais injoignables. *Lues dans le code (`Hoppscotch_CloudRun/hoppscotch.tf`) ; non testées.*

#### Pour aller plus loin {#explore-further-6}

- `curl -sI "http://$LB_HOST/"` renvoie une redirection vers `https://$LB_HOST/` — en préservant l'hôte. Appeler par l'adresse IP brute génère une non-correspondance de certificat ; utilisez toujours l'hôte nip.io.
- Vérifiez les accès au CDN sur un élément statique : trouvez-en un avec `curl -s "https://$LB_HOST/" | grep -o 'src="/[^"]*\.js"' | head -1`, demandez-le deux fois avec `curl -sI` et recherchez l'en-tête `age`. Les bundles de Hoppscotch sont des fichiers statiques, ce qui en fait de bons candidats pour le CDN. *Non mesuré sur ce module.*

#### Points de vigilance {#watch-out-for-7}

- Ne laissez pas une requête vers l'URL directe `run.app` servir de signal de santé — elle est fermée par conception dès que l'équilibreur de charge est actif.
- Le certificat d'un domaine personnalisé reste `PROVISIONING` tant que son enregistrement DNS A ne pointe pas vers `$LB_IP`.
- N'insérez jamais `0.0.0.0/0` dans `admin_ip_ranges` ; cela dispense tout le monde du WAF.

#### Rétablir {#revert-8}

```hcl
enable_cdn         = false
enable_cloud_armor = false
admin_ip_ranges    = []
```

L'équilibreur de charge, le certificat, l'adresse IP et la règle sont détruits et les règles d'entrée (ingress) reviennent à votre valeur `ingress_settings` (`all`), ce qui rouvre l'URL `run.app`. Si vous avez utilisé un domaine personnalisé, supprimez vous-même son enregistrement DNS.

---

*Vérifié sur `App_CloudRun`, groupe 17 de ce module — équilibreur de charge, certificat nip.io, règle WAF attachée, CDN et erreur 403 sur la sonde XSS ; non réexécuté sur Hoppscotch.*

---

### Lab 11 — Cloud Storage et NFS (Groupe 11) {#lab-11--cloud-storage--nfs-group-11}

> **Objectif :** constater que Hoppscotch n'a besoin d'aucun stockage propre, puis activer Cloud Storage et
> ajouter un bucket ainsi qu'un point de montage GCS Fuse de la même manière que vous le feriez pour une application qui en a besoin.

**Vous allez :** confirmer que la configuration de base ne comporte pas de bucket d'application · activer Cloud Storage et ajouter un bucket · le monter
dans la révision · relire le point de montage.
**Temps :** 25 min · **Coût :** faible · **Prerequisites / external setup :** les deux options CMEK
créent un anneau de clés KMS et des clés ; elles n'ont pas été testées lors du test du groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Détermine si le module provisionne des buckets GCS. Hoppscotch est sans état et ne requiert généralement aucun stockage persistant. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner. Utilisé uniquement lorsque create_cloud_storage a la valeur true. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le conteneur. Hoppscotch est sans état et ne nécessite pas de NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs a la valeur true. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes du système de fichiers à l'aide de GCS Fuse. Nécessite l'environnement d'exécution de 2e génération (gen2). |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un anneau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur (encrypter/decrypter). |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement CMEK des images de conteneurs. |

L'état de Hoppscotch réside dans le navigateur de chaque utilisateur, le module définit donc `create_cloud_storage = false`
et sa configuration ne déclare aucun bucket ni aucun montage. `storage_buckets` n'est pris en compte que lorsque
`create_cloud_storage = true`.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab" },
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "lab"
  { name = "lab", bucket_name = "", mount_path = "/mnt/lab", readonly = true },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-lab` et déploie une nouvelle révision incluant le volume. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect gcs-$SERVICE-lab at /mnt/lab
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # 200, unchanged
```

Hoppscotch ne lit jamais `/mnt/lab` ; l'intérêt réside dans le mécanisme. *La création de buckets et le montage
GCS Fuse ont été vérifiés sur `Odoo_CloudRun`, groupe 11 ;
non réexécutés sur Hoppscotch.*

#### Pour aller plus loin {#explore-further-7}

- `manage_storage_kms_iam = true` chiffre les buckets à l'aide d'une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-lab" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-8}

- `enable_nfs` n'est pas nécessaire : l'activer monte un partage vide à l'emplacement `nfs_mount_path` que
  Hoppscotch n'utilise jamais, et ajoute inutilement une dépendance à un serveur NFS.
- La suppression d'une entrée de `storage_buckets` supprime ce bucket ainsi que son contenu (`force_destroy`
  vaut par défaut true).

#### Rétablir {#revert-9}

```hcl
create_cloud_storage = false
storage_buckets      = []
gcs_volumes          = []
```

Cette action supprime `gcs-$SERVICE-lab` et retire le point de montage.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » de Hoppscotch et le seul champ
> de base de données restant sur son formulaire.

**Vous allez :** confirmer qu'aucune base de données, utilisateur, secret ni socket Cloud SQL n'existe · voir les variables `DB_*` restantes.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non utilisé par Hoppscotch. Plage valide : 16–64. ATTENTION : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Elle régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, ce qui ne permet aucun retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |

La configuration de Hoppscotch fixe `database_type = "NONE"` et `enable_cloudsql_volume = false`, de sorte
que le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe ni aucun socket Cloud SQL. Le backend Hoppscotch, qui nécessiterait PostgreSQL, n'est pas déployé. `database_password_length` n'est lu
que lorsqu'il y a une base de données — le modifier n'a aucun effet ici.

#### Step 1 — Verify (nothing to configure) {#step-1--verify-nothing-to-configure}

```bash
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # none
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cloudsql|cloud-sql"                                                             # none
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "DB_(HOST|NAME|PORT)"
```

Attendez-vous à l'absence de secret de mot de passe et de volume Cloud SQL. Le socle injecte toujours `DB_NAME`,
`DB_PORT = 0` et un `DB_HOST` vide même en l'absence de base de données ; Hoppscotch les ignore. *Mesuré sur
la référence sans base de données `Homepage_CloudRun` ; l'absence de base de données est prouvée sur `App_CloudRun`.*

#### Points de vigilance {#watch-out-for-9}

- L'exécution complète de Hoppscotch (connexion, équipes, synchronisation) nécessite son backend et une base de données PostgreSQL.
- Ce module ne les déploie pas, et aucun paramètre ici ne les ajoute.

#### Rétablir {#revert-10}

Rien à annuler.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs ponctuels et récurrents autour de Hoppscotch.

**Vous allez :** ajouter un job d'initialisation · ajouter un job planifié qui vérifie le service · exécuter le
job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois lors du déploiement. Hoppscotch est sans état et ne nécessite aucun job d'initialisation. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run (par ex. pour le préchauffage périodique du cache). |

Hoppscotch n'intègre **aucun** job d'initialisation propre, votre liste constitue donc la totalité — il n'y a
rien à redéfinir.

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
initialization_jobs = [{
  name = "lab-marker", description = "Print a marker"
  image = "alpine:3.19", execute_on_apply = true
  command = ["/bin/sh", "-c"]
  args = ["echo 'lab init job ran' && date -u"]
  cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
cron_jobs = [{
  name = "page-check", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -sS -o /dev/null -w 'page %{http_code}\\n' \"$SERVICE_URL/\""]
  env_vars = { SERVICE_URL = "<paste $SERVICE_URL>" }
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-10}

Crée `$SERVICE-lab-marker`, `$SERVICE-page-check` ainsi que le déclencheur du planificateur, et exécute le job
d'initialisation. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud run jobs executions list --job="$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran"

gcloud scheduler jobs describe "$SERVICE-page-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-page-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-page-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # page 200
```

*Jobs fournis par le module et par l'appelant, chaînes et tâches cron vérifiés sur `Odoo_CloudRun`, Groupe 13 ; non réexécutés sur Hoppscotch.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `paused = true` sur l'entrée cron et réappliquez : le job du planificateur devient `PAUSED`.
- Ajoutez un second job d'initialisation avec `depends_on_jobs = ["lab-marker"]` pour observer l'ordre d'enchaînement.

#### Points de vigilance {#watch-out-for-10}

- Les jobs d'initialisation sont des conteneurs simples exécutant votre commande ; ils n'exécutent pas l'image de Hoppscotch.
- Les jobs Cloud Run nécessitent au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.
- Une vérification planifiée ciblant un service passant à zéro instance démarre une instance à chaque exécution.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** lire les sondes de Hoppscotch, configurer un test de disponibilité (uptime check) qui vous alerte, et ajouter votre propre alerte sur métrique.

**Vous allez :** inspecter les sondes actives · créer un test de disponibilité sur `/` · ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe). Hoppscotch démarre rapidement ; un court délai initial suffit. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). Vérifie périodiquement si le conteneur Hoppscotch en cours d'exécution est sain. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Cloud Monitoring (uptime check) qui sonde périodiquement le service Hoppscotch. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Politiques d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN`). |

**Quels champs de sonde sont actifs.** `startup_probe` et `liveness_probe` sont transmis à la configuration de Hoppscotch, que le socle utilise pour les sondes de la révision : toutes deux utilisent par défaut HTTP `/` sur le port 3000, ce qui renvoie l'enveloppe de la page (page shell) avec un code 200 littéral. Hoppscotch ne possède pas d'endpoint de santé dédié. `startup_probe_config` et `health_check_config` ne figurent pas sur ce formulaire et ne sont pas utilisés.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "hoppscotch-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée le test de disponibilité, son alerte d'échec (lorsque `support_users` est défini) ainsi que votre politique d'alerte, et déploie une nouvelle révision pour la modification des sondes. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Attendu : la sonde de vivacité indique `periodSeconds: 60` sur `/` ; un test de disponibilité
`$SERVICE-uptime-check` sur `/` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une politique pour `hoppscotch-request-volume`. *Sondes, test de disponibilité et politique d'alerte vérifiés sur `Odoo_CloudRun`, Groupe 14 ; non réexécutés sur Hoppscotch.*

#### Pour aller plus loin {#explore-further-9}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est intentionnel — un test ciblant un service passant à zéro instance signalera soit qu'il est hors ligne pendant son sommeil, soit le maintiendra actif et le facturera silencieusement comme toujours en ligne.

#### Points de vigilance {#watch-out-for-11}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte qu'un test externe échouerait indéfiniment alors même que le service est sain.
- `/` prouve que l'enveloppe de la page est servie, et non que l'application fonctionne dans un navigateur. Pour cela, ouvrez-la (Tâche 2).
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
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module transmet à l'application concernant Redis et l'impact de la configuration d'un mot de passe.

**Vous allez :** lire les variables Redis injectées · modifier le port · définir `redis_auth` et observer ce qui est ajouté et supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la VM NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_redis` | `false` | **Non** | Active Redis pour la limitation du taux de requêtes (rate limiting) et la détection de bots sur Hoppscotch. Recommandé pour les déploiements publics afin de prévenir les abus. Si défini sur true, configurez redis_host ou le module utilisera 127.0.0.1 par défaut. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est à true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. (ex. : '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification du serveur Redis. Laissez vide si Redis ne nécessite pas d'authentification. Traité comme une donnée sensible. La définition d'une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-12}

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

#### Pour aller plus loin {#explore-further-10}

- Définissez `enable_redis = true`, `redis_host = ""` et `enable_nfs = false` dans un projet sans serveur NFS détectable : le plan échoue, car il n'y a aucun hôte vers lequel basculer.

#### Points de vigilance {#watch-out-for-12}

- Une application qui ne lit que `REDIS_URL` perd sa configuration Redis dès que vous définissez `redis_auth` ; une telle application doit construire elle-même l'URL à partir de `REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH`.
- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Des valeurs erronées entraînent l'incapacité de l'application à se connecter tandis que le déploiement réussit.
- **L'interface front-end de Hoppscotch n'utilise pas Redis.** Ce lab montre uniquement ce que le socle injecte ; le texte du formulaire concernant la « limitation du taux de requêtes et la détection de bots » ne s'applique pas à ce module. Définissez `enable_redis = false` lorsque vous avez terminé.

#### Rétablir {#revert-13}

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` réapparaît et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit détaillés et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a bien été créé.

**Vous allez :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20–30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / external setup :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR du sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvert automatiquement s'il est vide. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont journalisées mais pas bloquées. Recommandé pour un déploiement initial. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager VPC-SC. Découvert automatiquement s'il est vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. Augmente le volume des journaux et les coûts de stockage. |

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

**Update** (~3–5 min). Dans un projet sans organisation, ou imbriqué dans un dossier sans `organization_id`, le journal affiche `WARNING: VPC Service Controls skipped — …` et aucun périmètre n'est créé ; l'apply réussit tout de même.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Comparez avec les sorties du déploiement sur la page de déploiement RAD : `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. Lorsque VPC-SC a été ignoré, `vpc_sc_enabled = false` et `vpc_sc_perimeter_name` sont vides **alors même que vous avez défini `enable_vpc_sc = true`** — le module indique ce qui s'est réellement produit, et non ce qui a été demandé. Fiez-vous à la sortie et à la liste des périmètres, et non à l'entrée. *Vérifié sur `App_CloudRun` ; non rejoué sur Hoppscotch.*

Si un périmètre en mode simulation (dry-run) existe, lisez ses refus potentiels :

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Pour aller plus loin {#explore-further-11}

- Lisez un secret (par exemple le `lab-api-key` du Lab 6 : `gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"`) et recherchez l'entrée DATA_READ correspondante dans l'explorateur de journaux (Logs Explorer) — elle n'existe que si la journalisation d'audit est activée.

#### Points de vigilance {#watch-out-for-13}

- `vpc_sc_dry_run = false` lors de sa première activation peut bloquer simultanément Cloud Build, les déploiements et l'application en cours d'exécution si une identité ou une IP est absente des niveaux d'accès.
- Si `admin_ip_ranges` est vide, VPC-SC est ignoré pour éviter de bloquer l'accès aux administrateurs.

#### Rétablir {#revert-14}

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle (scaler)** en modifiant les entrées de min/max instances et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification du service, de sorte que le scaling est une modification de configuration et non une
   modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Voir le Lab 4.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite ou mise en miroir et une nouvelle révision est déployée. Voir le Lab 3.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Relancer un job** que vous avez ajouté (Lab 13) : `gcloud run jobs execute "$SERVICE-<job>" --project="$PROJECT" --region="$REGION" --wait`. Les jobs d'initialisation avec `execute_on_apply = true` s'exécutent également à chaque **Update**. Hoppscotch ne possède pas de jobs de base de données.

6. **Rien à sauvegarder côté serveur.** Les données utilisateur résident dans chaque navigateur ; demandez aux utilisateurs d'exporter leurs collections et environnements (Lab 7).

7. **Après une mise à niveau**, les utilisateurs qui voient l'ancienne application doivent recharger la page ou effacer le service worker du site (Tâche 2).

8. **Attention aux quotas régionaux.** Un service toujours actif (always-on) monopolise le quota de CPU Cloud Run 24h/24 et 7j/7. Réduisez la voilure avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant de signaler `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'Explorateur de journaux :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-page-check\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** n'existe que si vous l'avez activé **et** que le service maintient au moins une instance chaude (Lab 14) ; confirmez qu'il est au vert sous Surveillance → Tests de disponibilité, et examinez Alertes → Règles.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 22), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Journaux → Explorateur de journaux** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Ce sont des diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux à la recherche d'erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. Une valeur `container_port` incorrecte ou une sonde de démarrage (startup probe) sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans journaux de conteneur :** lisez le titre de la page (Lab 5) — erreur 404 de Google (absence de `run.invoker` ou chemin géré par le front-end tel que `/healthz`) ou 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **Le trafic du navigateur va vers `api.hoppscotch.io` :** la page a été servie sans les valeurs `VITE_*`, ou le navigateur exécute une ancienne copie mise en cache. Vérifiez l'environnement (Task 2, étape 2) et désenregistrez le service worker.
- **Les URL `VITE_*` pointent vers un hôte qui ne répond pas :** comparez l'hôte de l'environnement avec `$SERVICE_URL`. Le wrapper construit l'URL à partir de l'entrée `region` ; si le service s'exécute en réalité dans une région différente (le socle utilise la région du sous-réseau Services_GCP qu'il trouve), l'URL calculée est erronée. L'envoi de requêtes fonctionne toujours ; les URL affichées ne le sont pas.
- **La connexion, les équipes ou la synchronisation ne fonctionnent pas ; la console affiche une erreur backend :** attendu — ce module déploie uniquement le front-end (Vue d'ensemble).
- **Les collections ont disparu :** elles sont stockées par navigateur. Un navigateur, un appareil, une fenêtre de navigation privée différente ou des données de site effacées démarrent à vide (Lab 7).
- **Échec du build de l'image :** généralement un tag `application_version` qui n'existe pas pour `hoppscotch/hoppscotch-frontend` (Lab 3). Lisez Cloud Build → Historique.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Test de disponibilité en échec sur un service sain :** il sonde `/healthz` via le front-end ; utilisez `/` (Lab 14). Aucun test de disponibilité : le service passe à zéro instance.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor prennent 5 à 10 minutes pour prendre effet après l'apply (Lab 10).
- **Échec de l'apply sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces vérifications s'exécutent avant toute modification (Labs 2, 5, 10). Les vérifications propres à la base de données ne s'exécutent **pas** sur ce module (Labs 6, 7, 9).
- **Échec du build ou de la mise en miroir de l'image :** consultez l'historique de Cloud Build pour le journal du build en échec sous Cloud Build → Historique.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution et assurez-vous que tous les secrets référencés existent dans Secret Manager. Avec une barrière active, une identité extérieure à `fence_administrators` est rejetée par conception.
- **`Quota exceeded` / 503 sans journaux lors du démarrage à froid :** le quota de processeur Cloud Run régional est épuisé par les services permanents ; réduisez les autres avec `min_instance_count = 0` et attendez quelques minutes.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, le bucket de sauvegarde (et tout bucket ajouté dans Lab 11), les secrets et jobs Cloud Run que vous avez ajoutés, ainsi que l'image construite. Les ressources possédées par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici. Les collections des utilisateurs restent dans leurs navigateurs.

Les labs de fonctionnalités peuvent laisser des éléments que le module ne possède pas — supprimez-les vous-même :

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 6 | Le secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | La marque OAuth / l'écran de consentement | ne peut pas être supprimé ; sans danger |
| Lab 10 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab 8 | L'attestateur Binary Authorization / clé KMS créée par le module si absente | ressources de projet partagé ; à conserver ou à supprimer délibérément |
| Lab 22 | Une politique d'accès VPC-SC réutilisée depuis l'organisation | appartient à l'organisation ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes propres à Hoppscotch pour les tâches 3 à 6 {#hoppscotch-specific-notes-for-tasks-36}

- **Front-end uniquement.** Aucun backend, tableau de bord d'administration, base de données ou Redis n'est déployé ; la connexion, les équipes, la synchronisation et les codes courts ne fonctionnent pas, par conception.
- **Pas de connexion.** L'application est publique avec l'ingress par défaut. Utilisez IAP (Lab 5) si seule votre équipe doit y accéder.
- **Les données utilisateur sont dans le navigateur.** Rien côté serveur à sauvegarder ou à restaurer ; les utilisateurs exportent leurs propres collections (Lab 7).
- **Les URL auto-référencées sont calculées.** Les URL `VITE_*` proviennent de l'adresse `run.app` prédite ; elles ne suivent pas l'hôte d'un équilibreur de charge ou d'un domaine personnalisé (Lab 10).
- **Les mises à niveau** consistent en un nouveau build (Lab 3) ; les navigateurs les récupèrent lorsque le service worker se met à jour.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit. Les lignes décrivant les bases de données, Redis ou Cloud SQL (`application_database_*`, `backup_file`, les alias `db_*_env_var_name`, `sql_instance_*`, `enable_cloudsql_volume`, `database_type`) n'ont aucun effet sur Hoppscotch, qui n'a pas de base de données. Plusieurs variables du groupe 0 sont déclarées ici mais ne sont pas transmises du tout au socle — parmi elles `database_type`, `enable_cloudsql_volume`, `additional_services`, `container_resources`, `max_revisions_to_retain` et les paramètres de rétention des images — par conséquent, les modifier ne change rien.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le parcours de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée devrait demander d'elle-même. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si la valeur est vraie, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il soit répertorié publiquement dans le catalogue ; false le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Exige que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au moment de l'apply avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP à partir de scripts shell. Requis pour les déploiements inter-projets où l'exécutant Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécutant. |
| `display_name` | `"Hoppscotch"` | Oui | Nom explicite de l'application. Affiché dans l'interface de la plateforme et les tableaux de bord de surveillance (par exemple, 'Hoppscotch'). |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Remplit la description du service Cloud Run (par exemple, 'Hoppscotch API development platform'). |
| `container_port` | `3000` | Oui | Port TCP sur lequel l'application Web Hoppscotch écoute à l'intérieur du conteneur. Par défaut à 3000. |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy. Hoppscotch n'utilise pas de base de données — laissez à false. |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Définissez sur 0 pour désactiver le nettoyage. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_host_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'hôte — sur Cloud Run, il s'agit de l'**IP privée** de l'instance, et non du chemin de socket. |
| `db_user_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'utilisateur. |
| `db_name_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour le port. |
| `service_url_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour l'URL du service (`CLOUDRUN_SERVICE_URL`). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Hoppscotch n'utilise pas de base de données — cela doit rester 'NONE'. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneur sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement avec socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR dans le pod ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts de additional_services (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole autre que HTTP/boucle locale (loopback) que la communication de service à service Cloud Run ne peut pas transporter, par exemple un MongoDB auquel l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (ingress) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Oui | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal en tant que `<NAME>_URL` (ou `output_env_var_name`). L'ingress par défaut est interne uniquement. |
| `application_database_name` | `"crappdb"` | Oui | **Inerte.** La base de données porte toujours le nom de `$SERVICE` (les tirets sont remplacés par des underscores). |
| `application_database_user` | `"crappuser"` | Oui | **Inerte.** L'utilisateur porte toujours le nom de `$SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description enregistrée sur le service Cloud Run. |
| `application_display_name` | `"App_CloudRun Application"` | Oui | Nom explicite pour l'interface de la plateforme et les tableaux de bord. |
| `backup_file` | `"backup.sql"` | **Non** | Un simple **nom de fichier** — le module construit lui-même `gs://gcs-$SERVICE-backups/<file>`. |
| `container_build_config` | voir `variables.tf` | Oui | Chemin/contenu du Dockerfile, contexte, `build_args`, dépôt cible, `base_image` pour le build personnalisé. |
| `container_resources` | voir `variables.tf` | Oui | Limites de processeur / mémoire (optionnel `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire contenant le mot de passe (même secret que `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Oui | Idem ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) Cloud Run, qui vérifie périodiquement si le conteneur en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Assurez-vous que l'endpoint de vérification de santé répond rapidement et n'effectue pas d'opérations lourdes. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin de l'exécution d'un job d'initialisation ou de configuration de base de données avant d'avorter. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué échoue rapidement lors de l'apply au lieu de se figer jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur les temps d'attente de tâche (task timeout) du job multipliés par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Défini par les modules d'application dont les scripts post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_mysql_plugins = true et un database_type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant de les activer. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) en cas d'appel depuis un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement de cette variable. La définition de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **No** | CIDR du sous-réseau primaire du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **No** | Cible une instance spécifique au lieu d'effectuer une découverte. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage (startup probe) Cloud Run, qui détermine quand le conteneur est prêt à recevoir du trafic après son démarrage. Cloud Run n'acheminera pas de requêtes vers l'instance tant que la sonde de démarrage n'aura pas réussi. Utilisez un period_seconds et un failure_threshold généreux pour les applications lentes à démarrer. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajout de destinataires d'alertes et de libellés de coûts, et exécution de Hoppscotch sous son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Modification du nom d'affichage et de la description de l'application, incrémentation de `application_version` et suivi de la nouvelle image et de la révision qu'elle produit |
| Lab 4 — Exécution et passage à l'échelle | Dimensionnement du vCPU et de la mémoire, suppression des démarrages à froid (cold starts), exécution de plusieurs instances et répartition du trafic entre les révisions |
| Lab 5 — Ingrédients, VPC et IAP | Contrôle des accès à l'URL `run.app` et ajout d'une authentification Google devant une application qui ne dispose pas de sa propre connexion |
| Lab 6 — Variables d'environnement et secrets | Injection de variables d'environnement en clair et issues de Secret Manager, observation du déplacement automatique d'une variable nommée avec des identifiants vers Secret Manager, et ajout de libellés et d'annotations sur le service |
| Lab 7 — Sauvegarde et maintenance | Explication de l'absence de données à sauvegarder pour la base de données ici, et de ce que constituent réellement les données Hoppscotch d'un utilisateur |
| Lab 8 — CI/CD et intégration GitHub | Activation de Binary Authorization et lecture de la politique ; parcours (ou exécution) du pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Constat de l'absence de scripts SQL personnalisés à exécuter sur Hoppscotch, qui ne comporte pas de base de données |
| Lab 10 — Cloud Armor et CDN | Placement d'un équilibreur de charge HTTPS global, d'un WAF Cloud Armor et d'un CDN en amont du service, et observation du blocage d'une sonde XSS |
| Lab 11 — Cloud Storage et NFS | Activation de Cloud Storage, ajout d'un bucket et d'un montage GCS Fuse, et compréhension des raisons pour lesquelles Hoppscotch n'a besoin ni de l'un ni de l'autre |
| Lab 12 — Backend de base de données | Compréhension de la configuration « sans base de données » de Hoppscotch et des paramètres de base de données restants |
| Lab 13 — Jobs et tâches planifiées | Ajout de votre propre job d'initialisation et d'un job planifié qui vérifie le service |
| Lab 14 — Observabilité et santé | Lecture des sondes de Hoppscotch, ajout d'un test de disponibilité et d'une alerte personnalisée |
| Lab 21 — Cache Redis | Observation précise des variables Redis injectées par le module, et de la façon dont le paramètre `redis_auth` les modifie |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activation d'une journalisation d'audit détaillée, tentative de création d'un périmètre VPC-SC et vérification de sa création effective |
