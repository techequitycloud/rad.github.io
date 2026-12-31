---
title: "Spoolman sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Spoolman sur Cloud Run dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Spoolman_CloudRun.md @ ce7fdd13 sha256:6d1386dfb174 -->

# Spoolman sur Cloud Run — Guide de lab {#spoolman-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Spoolman_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 40 minutes, la majeure partie consistant à attendre le premier
déploiement ; chaque lab de fonctionnalité 10 à 45 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Spoolman est un inventaire open-source auto-hébergé pour filament d'imprimante 3D : il suit les fournisseurs,
les filaments et les bobines individuelles, ainsi que la quantité de matière restante sur chacune. C'est un
processus unique en Python (FastAPI) qui sert également son interface web. Le module **Spoolman sur Cloud Run**
déploie l'image préconstruite `ghcr.io/donkie/spoolman:<application_version>`, mise en miroir dans Artifact Registry
(il n'y a pas de build personnalisé), en tant que service Cloud Run écoutant sur le port 8000, adossé à une base de
données PostgreSQL 15 sur Cloud SQL. C'est un wrapper léger : les éléments spécifiques à Spoolman proviennent
de la configuration partagée de Spoolman — l'image, `SPOOLMAN_DB_TYPE = postgres` (par défaut, Spoolman utilise un
fichier SQLite local), les noms de connexion `SPOOLMAN_DB_*` et les sondes HTTP sur `/api/health`.
Spoolman ne nécessite aucun secret propre, aucun bucket ni aucun job d'initialisation : le job `db-create` du socle
crée la base de données et l'utilisateur, et Spoolman exécute ses propres migrations Alembic à chaque démarrage.
Tout le reste — le service, les secrets, les jobs, les sauvegardes, la sécurité et la surveillance — provient
du socle App_CloudRun.

**Spoolman n'a pas de connexion.** Le module n'initialise aucun compte et Spoolman n'en a aucun propre,
si bien que par défaut, seul le réseau propre du projet y accède (`ingress_settings = "internal"`). La tâche 1 ouvre
le site de ce lab à Internet afin que vous puissiez travailler depuis votre poste de travail : toute personne
trouvant l'URL peut alors la lire et la modifier. Utilisez uniquement des données fictives. Le lab 5 montre comment
fermer cet accès ou placer une connexion Google en amont.

Ce lab concerne l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non le suivi des bobines
de Spoolman. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous
choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1–2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe
  (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans
  n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers
  configurer → apply → vérifier → explorer → revenir en arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Spoolman avec les valeurs par défaut, ajouter une première bobine et trouver toutes les ressources qu'il a créées | 30–40 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Spoolman sous son propre compte de service au lieu de celui partagé par le tenant | 20–25 min | Non | Isolation seule : un rôle IAM au niveau de l'organisation |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer le nom d'affichage/la description de l'application, épingler un tag de version Spoolman et tracer l'image mise en miroir et la révision qu'elle produit | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le CPU/la mémoire, supprimer les démarrages à froid (cold starts) et répartir le trafic entre les révisions | 30–40 min | Oui (instance chaude) | Aucun |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Contrôler qui peut accéder à l'URL `run.app` et placer une connexion Google en amont de Spoolman, qui ne dispose pas de sa propre authentification | 15–30 min | Non | IAP uniquement : un écran de consentement OAuth |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Injecter des variables d'environnement en clair et via Secret Manager, observer le déplacement automatique d'une variable nommée comme un secret vers Secret Manager, et attribuer des libellés/annotations au service | 20–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et suivre la procédure de restauration | 20–30 min | Faible | Aucun |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Activer Binary Authorization et relire la politique ; suivre (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy | 20 min (BinAuthz) / 40+ min (CI/CD) | Non | **[Configuration externe requise]** pour la CI/CD : dépôt GitHub + jeton ou installation d'application |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Préparer des scripts SQL ordonnés dans un bucket et faire exécuter ceux-ci par le module sur la base de données de l'application | 20–30 min | Non | Importer deux fichiers `.sql` (illustré) |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Placer le service derrière un équilibreur de charge HTTPS global, un WAF Cloud Armor et un CDN, et observer le blocage d'une sonde XSS | 30-40 min | **Oui** (équilibreur de charge, règle) | Aucun (domaine personnalisé optionnel : nécessite un DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Ajouter un bucket et un point de montage GCS Fuse, prouver que les fichiers survivent à une nouvelle révision et confirmer que les données de Spoolman ne dépendent ni de l'un ni de l'autre | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Trouver la base de données et les identifiants de Spoolman, voir les alias `SPOOLMAN_DB_*` dont il dépend et exécuter une rotation automatique des mots de passe de bout en bout | 30–40 min | Faible | Aucun |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Ajouter votre propre job d'initialisation et un job planifié qui appelle l'API de Spoolman | 25 min | Petit | Aucun |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Ajuster les sondes `/api/health` de Spoolman, créer un test de disponibilité et une politique d'alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Voir exactement quelles variables Redis le module injecte, et pourquoi Spoolman ne les lit pas | 10–15 min | Non | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit détaillée et tenter de configurer un périmètre VPC-SC, en vérifiant s'il a réellement été créé | 20–30 min | Oui (volume de journaux) | **[Configuration externe requise]** pour VPC-SC : une organisation GCP |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Spoolman depuis la plateforme RAD et localiser chaque ressource qu'il provisionne.
- Expliquer comment Spoolman accède à sa base de données PostgreSQL sur Cloud Run, et pourquoi cela importe plus que n'importe quel paramètre de stockage.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en relisant le service, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de
  service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la tâche
  1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Project Owner** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de données (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Toutes les autres données — y compris tout ce qui concerne les labs de fonctionnalités — sont modifiées ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez une fois ces variables shell ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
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

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Spoolman (Cloud Run)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme met en miroir l'image Spoolman dans Artifact Registry (il n'y a pas de build), crée le
   secret du mot de passe de la base de données, exécute le job `db-create` du socle (rôle et base de données) et
   démarre le service. Spoolman crée son schéma dans PostgreSQL au premier démarrage. Les premiers déploiements
   prennent environ **15 à 30 minutes** (Cloud SQL pèse lourd lorsque `Services_GCP` ne le fournit pas déjà).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms, afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~spoolman" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

4. Ouvrez le site de ce lab : **Update** le déploiement en activant **Enable advanced mode** (Activer le mode avancé) et définissez
   `ingress_settings = "all"` (Groupe 5). D'ici là, `curl "$SERVICE_URL/api/health"` depuis votre
   poste de travail renvoie une erreur 404. Conservez cette valeur lors de chaque mise à jour ultérieure, jusqu'à ce que vous supprimiez le lab.

Le profil de base avec les valeurs par défaut : 1 vCPU / 512 Mio, passage à l'échelle à zéro (`min_instance_count = 0`), au plus
une instance, facturation du processeur basée sur les requêtes, sondes de démarrage HTTP et de vivacité sur `/api/health` (port
8000), le compartiment (bucket) `gcs-$SERVICE-backups` du socle, un export quotidien de la base de données à 02:00 UTC, pas de
compartiment d'application, pas de NFS et pas de Redis. Après l'étape 4, le service est public (`ingress_settings = "all"`
et le socle accorde à `allUsers` le rôle d'invocateur). Spoolman est une application classique de type requête/réponse, de sorte que
la mise à l'échelle à zéro ne lui coûte rien, hormis un démarrage à froid (cold start).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. Confirmez que Spoolman est opérationnel. `/api/health` ne nécessite pas d'authentification et constitue également le chemin de sonde :

   ```bash
   curl -s -w "\nHTTP %{http_code}\n" "$SERVICE_URL/api/health"     # expect HTTP 200
   curl -s "$SERVICE_URL/api/v1/info"; echo                           # version and database type
   ```

   `/api/v1/info` devrait renvoyer `DatabaseType.POSTGRES`. S'il renvoie SQLite, chaque écriture
   va dans un fichier à l'intérieur du conteneur et est perdue au démarrage à froid suivant. *La réponse PostgreSQL
   a été enregistrée sur la variante GKE (10/09/2026) ; sur Cloud Run, l'enregistrement du 18/08/2026 est un simple PASS.*

2. **Il n'y a pas de connexion à la première utilisation.** Ouvrez `$SERVICE_URL` dans un navigateur : l'interface de Spoolman s'ouvre
   directement pour toute personne disposant de l'URL. N'y insérez aucune donnée réelle avant d'avoir refermé le site ou
   appliqué IAP (Lab 5).

3. Prouvez l'aller-retour avec la base de données : ajoutez un fournisseur (vendor), un filament et une bobine (spool), puis forcez une nouvelle révision
   et rechargez la page. *Non exécuté dans l'enregistrement Cloud Run réutilisé.*

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   ```

   La bobine doit toujours s'y trouver : c'est une ligne dans Cloud SQL, et non un fichier dans le conteneur. (La mise à jour **Update** suivante
   supprime à nouveau `LAB_RESTART` ; c'est sans conséquence.)

4. Voyez ce que le profil de base a créé et comment Spoolman accède à sa base de données :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   # the database password only — Spoolman has no secrets of its own
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   # gcs-$SERVICE-backups only
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'].startswith(('SPOOLMAN_','DB_'))})"
   ```

   Attendez-vous à ce que `SPOOLMAN_DB_TYPE = postgres`, `SPOOLMAN_DB_HOST` et `DB_HOST` soient tous égaux à l'**IP privée**
   de Cloud SQL, que `SPOOLMAN_DB_PORT = 5432` et `SPOOLMAN_DB_USERNAME` / `SPOOLMAN_DB_NAME` soient égaux aux
   noms préfixés par le locataire créés par le socle, et que `SPOOLMAN_DB_PASSWORD` soit une référence
   de secret. La configuration de Spoolman ne demande pas le volume de socket Cloud SQL, aucun
   montage `/cloudsql` n'existe donc et Spoolman se connecte via TCP à l'intérieur du VPC avec `SPOOLMAN_DB_QUERY`
   vide (pas de `sslmode`). (Le commentaire en haut de la configuration partagée de Spoolman indique que Cloud
   Run obtient un socket ; le code ne le fait pas.) *Lu à partir du code ; les valeurs injectées n'ont pas
   été enregistrées lors d'une campagne.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Environnement de déploiement et isolation (Groupe 2) {#lab-2--deployment-environment--isolation-group-2}

> **Objectif :** acheminer les alertes vers votre équipe, étiqueter chaque ressource pour le reporting des coûts, et exécuter
> Spoolman sous son propre compte de service à moindre privilège au sein d'un projet partagé.

**Vous allez :** ajouter des utilisateurs de support et des libellés · basculer l'identité d'exécution vers un compte de service dédié · découvrir comment fonctionne la barrière optionnelle IAM-deny et pourquoi elle nécessite un accès au niveau de l'**organisation**.
**Durée :** 20 à 25 min · **Coût :** aucun · **Prérequis / configuration externe :** la barrière nécessite `roles/iam.denyAdmin` et `roles/resourcemanager.tagAdmin`, et `iam.denyAdmin` ne peut être accordé qu'au niveau de l'**organisation** (ou du dossier) — un propriétaire de projet (Owner) seul ne peut pas l'activer.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs disposant d'un accès IAM au projet et ajoutés en tant destinataires pour les alertes et notifications de surveillance. (ex. : ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Yes | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. À utiliser pour appliquer des politiques de marquage organisationnelles telles que le centre de coûts, l'environnement ou l'équipe propriétaire. (ex. : &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Exécute cette application sous son PROPRE compte de service (cet identifiant de compte, de 6 à 30 caractères : lettres minuscules, chiffres et tirets) au lieu du compte partagé cloudrun-sa-&lt;tenant>. Le compte dédié n'obtient que les rôles réseau, client Cloud SQL et journalisation à l'échelle du projet, ainsi que l'accès aux secrets, buckets et jobs propres à cette application, de sorte qu'il ne peut pas lire les secrets des autres applications et vice-versa. À utiliser pour toute application exécutant des instructions influencées par des entrées non fiables, telles qu'un agent IA. Laisser vide conserve le compte partagé. Changer un déploiement en cours peut casser une application qui dépendait des attributions à l'échelle du projet du compte partagé. |
| `fence_enabled` | `false` | **No** | Isole cette application au sein d'un projet partagé : ses secrets, buckets, services et jobs sont étiquetés, et une politique de refus IAM (deny) permet uniquement à son propre compte de service et à fence_administrators d'y accéder, de sorte que le compte partagé perd son accès à l'échelle du projet. Nécessite dedicated_service_account_id. Le déployeur a besoin de roles/resourcemanager.tagAdmin et roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Adresses e-mail des personnes autorisées à accéder aux ressources cloisonnées de cette application lorsque fence_enabled est actif : quiconque déploie l'application et les administrateurs de secours (break-glass). (ex. : ['admin@example.com']) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "home" } # lowercase keys/values
dedicated_service_account_id = "spoolman-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: spoolman-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~spoolman-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Spoolman still works under the new identity (database password secret and database reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"   # expect 200
```

#### Pour aller plus loin {#explore-further}

- Comparez avec le compte partagé : listez les rôles de `cloudrun-sa-*` de la même manière. Le compte partagé dispose d'un accès à l'échelle du projet à tous les secrets de chaque application dans le tenant ; le compte dédié est limité aux secrets de cette application, il ne peut donc pas lire les identifiants d'une autre application.
- Lisez la politique IAM du secret pour voir l'attribution par secret :
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Barrière (parcours de lecture seule si vous n'avez pas les rôles d'organisation).** Avec `fence_enabled = true`, le plan teste d'abord les permissions de l'identité qui déploie ; si `iam.denyAdmin` ou `tagAdmin` est manquant, il **échoue au moment du plan** avec un message nommant la permission manquante, avant qu'aucune ressource ne soit créée. En cas de succès, vous verrez une clé de tag `fence-$SERVICE` liée aux ressources de l'application et une politique de refus qui bloque tous les principaux à l'exception du compte dédié et de `fence_administrators`.

#### Points de vigilance {#watch-out-for}

- Modifier `dedicated_service_account_id` après coup réaffecte chaque job et le service ; faites-le
   pendant une période creuse. Effacer cette valeur ramène Spoolman vers le compte partagé. Le nouveau compte
   a besoin du secret du mot de passe de la base de données ; ouvrez la liste des bobines après le changement pour confirmer.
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

> **Objectif :** modifier le nom et la version de l'application, et suivre le rattachement à une version (pin) jusqu'à une image mise en miroir et une révision nouvellement créées.

**Vous allez :** définir un nom d'affichage et une description · épingler `application_version` à un tag de version et observer la mise en miroir de l'image ainsi que le déploiement d'une nouvelle révision · confirmer quel nom ne doit jamais changer.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"spoolman"` | **No** | Identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre et comporter entre 1 et 20 caractères alphanumériques minuscules ou tirets (par exemple, 'spoolman'). |
| `application_display_name` | `"Spoolman"` | Yes | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme, la console Cloud Run et les tableaux de bord de surveillance (par exemple, 'Spoolman'). |
| `application_description` | see `variables.tf` | Yes | Brève description de l'objectif de l'application. Remplit le champ de description du service Cloud Run et la documentation de la plateforme (par exemple, 'Gestionnaire de filaments autohébergé pour l'impression 3D'). |
| `application_version` | `"latest"` | Yes | Tag de version appliqué à l'image de conteneur et utilisé pour le suivi du déploiement. Incrémentez cette valeur pour déclencher un nouveau build d'image et une nouvelle révision (par exemple, '1.0.0', 'latest'). |

#### Étape 1 — Configurer {#step-1--configure-1}

Choisissez un tag de version exact sur la page du paquet `ghcr.io/donkie/spoolman` (la valeur par défaut est
`latest`). Choisissez celui qui correspond, selon vous, à l'état actuel de `latest`, afin que le schéma n'évolue pas :

```hcl
application_display_name = "Spoolman (lab)"                 # free text, safe to change any time
application_description  = "Filament inventory — lab walkthrough"
application_version      = "<an exact Spoolman release tag>"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

Effectuez un **Update** en mode avancé. Il n'y a pas de build : la plateforme met en miroir le nouveau tag dans Artifact
Registry et crée une nouvelle révision ; les champs de nom mettent à jour le service en place. Rien n'est
détruit. Durée d'environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Le chemin de mise en miroir préconstruit a été vérifié sur Homepage (exécution représentative du 18/11/2026) ; il n'a pas été réexécuté sur Spoolman.*

```bash
# The image now carries your tag (or its @sha256 digest) in Artifact Registry
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

curl -s "$SERVICE_URL/api/v1/info"; echo      # the version Spoolman reports
```

Vos bobines sont toujours listées : la base de données survit à une nouvelle révision.

#### Pour aller plus loin {#explore-further-1}

- Retournez à `application_version = "latest"` : le tag `latest` est réutilisé, il est donc impossible de deviner
  ce qui s'exécute d'après le tag. Lisez plutôt l'empreinte (**digest**) de l'image à partir de la révision
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Réappliquez l'apply avec la *même* version : aucune nouvelle mise en miroir ni nouvelle révision n'est créée.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement**, même si le formulaire n'affiche pas d'avertissement. Tous deux sont intégrés dans le nom de chaque ressource ; un changement crée un service, une base de données, des buckets et des secrets flambant neufs, tout en rendant les anciens orphelins ou en les détruisant.
- `application_name` plus `tenant_id` doivent respecter le budget de nommage de 63 caractères — une vérification au moment du plan rejette les noms trop longs.
- Spoolman met à jour son schéma lors du premier démarrage d'une image plus récente. Revenir à un tag plus ancien
  ensuite n'est pas pris en charge ; effectuez d'abord un export (Lab 7).

#### Rétablir {#revert-1}

```hcl
application_display_name = "Spoolman"
application_description  = "Self-hosted filament manager for 3D printing — tracks spools, vendors, and material usage"
application_version      = "latest"     # only if the pinned tag is not newer than latest
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner correctement Spoolman, supprimer les démarrages à froid (cold starts) et déployer en toute sécurité avec le découpage du trafic.

**Vous allez :** augmenter le processeur/la mémoire · passer à un processeur toujours alloué et à une instance chaude · autoriser une
deuxième instance · étiqueter et répartir le trafic entre les révisions · voir quels champs d'exécution sont actifs.
**Durée :** 30–40 min · **Coût :** oui — `min_instance_count = 1` avec un processeur toujours alloué facture
une instance 24h/24 (environ 40 $ US supplémentaires par mois pour 1 vCPU) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le service Cloud Run est déployé. Définissez sur false pour provisionner uniquement l'infrastructure dépendante (secrets, stockage, IAM) sans déployer le conteneur de l'application. Utile pour les déploiements par étapes ou les workflows privilégiant l'infrastructure. |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine la provenance de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une image existante depuis un registre, ou 'custom' pour compiler une image modifiée à partir du code source avec Cloud Build. (par ex. 'prebuilt' ou 'custom'). Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_image_mirroring` | `true` | Oui | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages dans les environnements de production. Désactivez uniquement si l'image est déjà disponible dans un registre privé. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur. Spécifiée en millicores (par ex. '1000m' = 1 vCPU). (par ex. '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur. Spécifiée en Mi ou Gi (par ex. '512Mi', '2Gi'). (par ex. '512Mi', '2Gi') |
| `min_instance_count` | `0` | Oui | Nombre minimal d'instances de conteneur Cloud Run à maintenir en activité à tout moment. Définissez sur 0 pour activer la mise à l'échelle à zéro (les instances s'arrêtent en cas d'inactivité, ce qui réduit les coûts). Définissez sur 1 ou plus pour éliminer les démarrages à froid. Plage valide : 0-1000. (par ex. 0, 1) |
| `cpu_always_allocated` | `false` | Oui | Conserver le processeur entre les requêtes (facturation basée sur les instances). Nécessaire pour le travail effectué par l'application sans requête : planificateurs, workers de file d'attente, jobs programmés. Valeur par défaut `false` : processeur uniquement pendant le traitement d'une requête, ce qui coûte moins cher. |
| `max_instance_count` | `1` | Oui | Nombre maximal d'instances de conteneur Cloud Run autorisées à s'exécuter simultanément. Sert de plafond de coûts et prévient une mise à l'échelle incontrôlée sous charge. Doit être supérieur ou égal à min_instance_count. Plage valide : 1-1000. (par ex. 3, 10) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le service Cloud Run. Utilisez 'http1' pour le protocole HTTP/1.1 standard (valeur par défaut pour la plupart des applications) ou 'h2c' pour HTTP/2 en clair lorsque l'application le prend en charge (ex. : 'http1' ou 'h2c'). |
| `execution_environment` | `"gen2"` | Oui | `gen2` est requis pour NFS et GCS Fuse ; `gen1` avec l'un ou l'autre est rejeté lors du plan. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes que Cloud Run autorise pour qu'une requête unique s'exécute avant de renvoyer un délai d'attente (timeout) 504. Augmentez cette valeur pour les opérations de longue durée. Plage valide : 0-3600. (par ex. 300) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix de Cloud SQL Auth Proxy est monté. La configuration de la base de données de l'application doit référencer ce chemin lors de l'utilisation de connexions par socket. Utilisé uniquement lorsque enable_cloudsql_volume est à true (ex. : '/cloudsql'). |
| `service_annotations` | `{}` | Oui | Annotations personnalisées de style Kubernetes appliquées à la ressource de service Cloud Run. À utiliser pour une configuration avancée de Cloud Run non exposée en tant d'attribut Terraform de premier niveau. (par ex. &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource de service Cloud Run. Celles-ci s'ajoutent à resource_labels et peuvent être utilisées pour l'attribution des coûts au niveau du service ou pour le regroupement opérationnel. (par ex. &#123; category = "production", tier = "frontend" }) |
| `traffic_split` | `[]` | Oui | Définit la répartition du trafic entre les révisions Cloud Run pour des déploiements canari (canary) ou bleu-vert. Chaque entrée attribue un pourcentage de trafic à une révision spécifique ou à la révision la plus récente. Le total de toutes les entrées doit être exactement égal à 100. Laissez vide pour envoyer tout le trafic vers la révision la plus récente. Exemple : [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit            = "2000m"   # 2 vCPU
memory_limit         = "1Gi"     # headroom above the 512 MiB default (gen2's floor)
min_instance_count   = 1         # no cold starts
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600
service_labels       = { tier = "home" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

Ce wrapper ne déclare pas `cpu_always_allocated`, le CPU reste donc basé sur les requêtes, ce qui convient à Spoolman : il n'effectue aucun travail sans requête.

**`container_build_config`** (également dans ce groupe) est la recette Cloud Build pour une image `custom`. Spoolman exécute l'image préconstruite (`container_image_source = "prebuilt"`) et la configuration de Spoolman n'embarque aucun Dockerfile, ce qui rend ce champ sans effet ; ne le modifiez pas. Le champ `container_image` du groupe 0 indique l'image `hello` de Cloud Run par défaut ; elle n'est pas transmise et ne modifie rien.

#### Étape 2 — Appliquer {#step-2--apply-2}

Attendez-vous à une mise à jour sur place du service et **d'une nouvelle révision**. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Attendu : `cpu: 2000m` (ou `'2'`), `memory: 1Gi`, `minScale: '1'`, `maxScale: '2'`, `timeoutSeconds: 600`, ainsi que votre libellé (label) et votre annotation. Vérifiez ensuite qu'une instance reste active (warm) : attendez 20 minutes sans trafic et mesurez le temps de réponse d'une requête — elle doit répondre en bien moins d'une seconde au lieu de subir un démarrage à froid.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"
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
- **Démarrage à froid, mesuré par vos soins.** Remettez `min_instance_count` à 0, attendez 20 minutes et chronométrez la première requête. Spoolman vérifie ses migrations à chaque démarrage, de sorte que la première requête après une période d'inactivité subit le temps de démarrage du conteneur ainsi qu'un aller-retour avec la base de données. *Non mesuré lors d'une campagne.*
- Essayez `min_instance_count = 3` avec `max_instance_count = 2` pour observer la validation au moment du plan.

#### Points de vigilance {#watch-out-for-2}

- `memory_limit` ne peut pas descendre en dessous de 512 Mio sur gen2.
- `container_port` doit rester à 8000 — Spoolman écoute sur ce port.
- Conservez `execution_environment = "gen2"` : les montages GCS Fuse et NFS (Lab 11) en ont besoin.
- `min_instance_count = 1` est ce qui rend le test de disponibilité du Lab 14 possible ; revenir à 0 supprime le test de disponibilité.
- Plusieurs instances partagent la base de données et rien d'autre, donc `max_instance_count = 2` est sûr en principe — Spoolman ne conserve aucun état dans le conteneur. Cela n'a pas été testé sur Cloud Run (la valeur par défaut est 1) ; la variante GKE utilise trois réplicas par défaut.

#### Rétablir {#revert-2}

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Le retour arrière (rollback) crée une révision supplémentaire et arrête la facturation des instances actives (warm).


---

### Lab 5 — Entrée réseau, VPC et IAP (Groupe 5) {#lab-5--ingress-vpc--iap-group-5}

> **Objectif :** contrôler quels réseaux peuvent atteindre l'URL `run.app` de Spoolman, exiger une connexion Google avant quiconque d'accéder à Spoolman (qui ne possède pas son propre système de connexion) et octroyer un rôle supplémentaire au compte d'exécution.

**Vous allez :** restreindre l'ingress et observer le code 404 distinct · choisir un mode d'egress · lire (ou appliquer) l'IAP et voir les barrières de sécurité (guardrails) au moment du plan.
**Temps :** 15 min (ingress/egress) ; +15 min pour l'IAP · **Coût :** aucun · **Prérequis / configuration externe :** l'IAP nécessite un **écran de consentement OAuth (marque OAuth)** dans le projet, créé dans la console Cloud (APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)) — gcloud ne peut plus en créer sur les nouveaux projets. Une marque ne peut pas être supprimée une fois créée.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `ingress_settings` | `"internal"` | Oui | `all`, `internal`, `internal-and-cloud-load-balancing`. Forcé sur la dernière valeur lorsque Cloud Armor/CDN est activé (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | `PRIVATE_RANGES_ONLY` ou `ALL_TRAFFIC` via le VPC (et son Cloud NAT). |
| `enable_iap` | `false` | **Non** | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application. Utilise l'intégration IAP native de Cloud Run — aucun équilibreur de charge (load balancer) requis. Lorsque cette option est activée, configurez iap_authorized_users et iap_authorized_groups pour accorder l'accès. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'user:email@example.com' ou 'serviceAccount:sa@project.iam.gserviceaccount.com'. Les utilisateurs doivent posséder un compte Google. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder à l'application via l'IAP. S'applique uniquement lorsque enable_iap est défini sur true. Utilisez le format 'group:name@example.com'. Préférable aux utilisateurs individuels pour la gestion des accès au niveau d'une équipe. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque l'IAP est activé. (par ex., ['group:engineering@example.com']) |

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
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"
# expect 404 from your workstation (the internal-ingress rejection)
```

C'est la valeur par défaut du module. Pour le reste du lab, définissez à nouveau `ingress_settings = "all"` et vérifiez que `/api/health` renvoie 200.

#### Pour aller plus loin {#explore-further-3}

- **IAP** (nécessite l'écran de consentement) :

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Vérification : une requête non authentifiée vers `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"` renvoie désormais **403**, tandis qu'un navigateur connecté en tant qu'utilisateur autorisé accède à l'interface de Spoolman. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` indique l'agent de service IAP comme invoqueur et aucun `allUsers`.
- **Mesures de protection, sans marque :** configurez `enable_iap = true` sans utilisateurs, ou dans un projet sans écran de consentement. Le plan échoue avant qu'aucun changement ne soit appliqué. C'est intentionnel : l'activation d'IAP supprime l'accès public lors du même apply, de sorte qu'un échec ultérieur ne laisserait Spoolman accessible par personne.
- `vpc_egress_setting = "ALL_TRAFFIC"`chemine tous les appels sortants effectués par Spoolman via Cloud NAT. Vérifiez que le service répond toujours avec un code 200.

#### Points de vigilance {#watch-out-for-3}

- Les trois erreurs 404 se ressemblent mais ont des significations différentes : `404 Page not found` = trafic entrant (ingress) interne ; la page `Error 404 (Not Found)!!1` de Google = permission d'invoqueur manquante ; la réponse 404 propre à Spoolman = chemin erroné.
- L'IAP et Cloud CDN s'excluent mutuellement — ne combinez pas l'IAP avec le `enable_cdn` du Lab 10.
- IAP est le **seul** moyen de connexion en amont de Spoolman ; il n'y a pas d'authentification applicative en aval. Cela en fait le lab le plus utile pour ce module — mais tout ce qui appelle l'API REST de Spoolman sans navigateur (intégrations d'imprimantes, scripts) ne peut pas franchir l'IAP. *Le chemin IAP a été vérifié sur `App_CloudRun`, et non sur Spoolman.*

#### Rétablir {#revert-3}

```hcl
ingress_settings      = "all"        # for this lab only; the default is "internal"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

La désactivation de l'IAP rétablit la liaison d'invoker public.

### Lab 6 — Variables d'environnement et secrets (Groupe 6) {#lab-6--environment-variables--secrets-group-6}

> **Objectif :** transmettre la configuration et les identifiants au conteneur de la bonne manière, et voir le module protéger un identifiant que vous auriez placé au mauvais endroit.

**Vous allez :** ajouter des variables d'environnement en clair · référencer un secret Secret Manager existant · observer la conversion d'une variable en clair nommée comme un identifiant en secret · ajouter une annotation de service personnalisée et des labels de service.
**Temps :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans la révision Cloud Run au moment de l'exécution. À utiliser pour la configuration d'application non sensible telle que les indicateurs de fonctionnalités (feature flags), les niveaux de journalisation ou les points de terminaison d'API. Pour les valeurs sensibles, utilisez plutôt secret_environment_variables. (p. ex., &#123; APP_ENV = "production", LOG_LEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement dans la révision Cloud Run. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. La valeur du secret est résolue au moment de l'exécution ; le texte clair n'est jamais stocké dans l'état Terraform. (p. ex., &#123; API_KEY = "my-api-key-secret", DB_PASSWORD = "app-db-password" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` non vide dont le nom ressemble à un identifiant (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) vers Secret Manager et l'injecte en tant que secret sous le même nom. Masqué dans les projets gérés par RAD. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes, après la création ou la mise à jour d'un secret, avant de procéder aux opérations dépendantes. Permet à la réplication globale de Secret Manager de se terminer avant que l'application n'essaie de lire la valeur du secret. Augmentez cette valeur si les déploiements échouent avec des erreurs de secret introuvable. Plage valide : 0 à 300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager. Configure une notification Pub/Sub pour alerter lorsqu'une rotation est requise. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours, '7776000s' pour 90 jours) |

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

#### Points de vigilance {#watch-out-for-4}

- Une clé `run.googleapis.com/…` dans `service_annotations` fait échouer l'apply — il s'agit d'annotations système.
- Les valeurs des secrets sont lues au **démarrage de l'instance** ; l'ajout d'une nouvelle version de secret n'atteint pas les instances en cours d'exécution tant qu'une nouvelle instance ne démarre pas.
- `secret_rotation_period` planifie uniquement une notification. Sans `enable_auto_password_rotation` (Lab 12), rien n'est soumis à rotation.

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
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron définissant le moment où le job automatisé de sauvegarde de la base de données et de NFS s'exécute. Utilise le format cron Unix standard en UTC. Laissez vide pour désactiver les sauvegardes planifiées. (ex. '0 2 * * *' pour tous les jours à 02:00 UTC, '0 */6 * * *' toutes les 6 heures) |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-$SERVICE-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Exécute `$SERVICE-backup-import` pendant l'apply pour restaurer `backup_file`. Avec `database_type = "NONE"`, il exécute `$SERVICE-files-import` à la place, ce qui restaure les fichiers d'un site disposant d'un dossier sur le disque partagé ou d'un bucket propre, et est rejeté lors du plan lorsque le site ne possède ni l'un ni l'autre. |
| `backup_source` | `"gcs"` | **Non** | Système source à partir duquel le fichier de sauvegarde est récupéré pour l'importation. Utilisez 'gcs' pour importer depuis un chemin Cloud Storage, ou 'gdrive' pour importer depuis un identifiant de fichier Google Drive. GCS est recommandé en production pour de meilleures sécurité et performances. Utilisé uniquement lorsque enable_backup_import est à true. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde à importer. Utilisez 'auto' pour détecter automatiquement le format à partir de l'extension du fichier (GCS uniquement). Pour les sources Google Drive, utilisez 'sql', 'tar' ou 'zip'. Utilisé uniquement lorsque enable_backup_import est à true (par ex., 'sql', 'gz', 'tar', 'auto') |
| `backup_file` | `"backup.sql"` | **Non** | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. : 'backup.sql', '2024-01-15-dump.sql.gz'). |

#### Étape 1 — Configurer {#step-1--configure-5}

Contrairement à l'application d'exemple du socle, la configuration de Spoolman n'intègre **pas** de `backup.sql`. Rien ne se trouve donc dans le bucket de sauvegardes à restaurer. `backup_file` est un nom de fichier simple situé au sein de `gs://gcs-$SERVICE-backups/`, et ce module le transmet bien au job d'importation.

**L'export de la base de données constitue l'intégralité de la sauvegarde.** Spoolman conserve tous les fabricants, filaments, bobines et paramètres dans PostgreSQL et rien sur le disque. Restaurer l'export restaure donc l'inventaire.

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
- **Restauration (lue dans le code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site contenant déjà des données, l'import s'arrête et ne modifie rien. Effectuez donc un second déploiement avec un autre `application_name` et `deploy_application = false`, puis copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom de fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis définissez `enable_backup_import = false`. Lors de son démarrage suivant, Spoolman met à jour un ancien schéma vers une version plus récente ; un dump provenant d'une version de Spoolman plus récente que l'image que vous exécutez peut ne pas se charger.

#### Points de vigilance {#watch-out-for-5}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non un URI. Un nom incorrect fait échouer le job d'importation, ainsi que l'apply.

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
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion GitHub Cloud Build v2 et un déclencheur (trigger) de push. Nécessite `github_repository_url` (vérification au moment du plan) et un jeton ou un jeton stocké existant. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | Personal Access Token (PAT) GitHub utilisé pour authentifier Cloud Build auprès du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. Pour le générer : GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Portées requises : repo, admin:repo_hook, workflow, read:user, user:email, read:org. Exclusif avec github_app_installation_id. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application Cloud Build GitHub, utilisé comme alternative à un Personal Access Token pour s'authentifier auprès de GitHub. Pour le trouver : GitHub Settings → Applications → Configure Google Cloud Build → copiez l'ID depuis l'URL (ex. .../installations/12345678). Exclusif avec github_token. Préféré pour les dépôts au niveau d'une organisation. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Fait basculer le pipeline CI/CD des déploiements Cloud Build directs vers un pipeline Google Cloud Deploy géré avec des étapes de promotion définies. Permet une livraison progressive contrôlée avec des approbations facultatives entre les étapes. Lorsqu'il est activé, Cloud Build crée une release Cloud Deploy déployant automatiquement sur dev ; procédez à la promotion vers staging et prod via la console Cloud ou 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et le service Cloud Run associé. Les noms d'étapes deviennent des noms de profils Skaffold et doivent être uniques. Définissez require_approval = true pour imposer une validation manuelle avant la promotion. Utilisé uniquement lorsque enable_cloud_deploy est à true. Pipeline par défaut : dev → staging → prod (prod requiert une approbation). Exemple : [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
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

> **Objectif :** exécuter vos propres scripts SQL ordonnés sur la base de données de Spoolman dans le cadre d'un déploiement.

**Vous allez :** préparer deux scripts interdépendants dans un bucket · les exécuter via le job du module · prouver qu'ils ont été exécutés dans l'ordre lexicographique avec les privilèges de l'utilisateur de l'application.
**Durée :** 20 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** un bucket pour les scripts. Ce module ne crée aucun bucket d'application, vous devez donc en créer un (illustré à l'étape 1).

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute le job `$SERVICE-custom-sql`, lançant chaque `.sql` situé sous le chemin dans l'ordre lexicographique. Nécessite un bucket, un chemin et une base de données (vérifications au moment du plan). |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL à exécuter sur la base de données (sans le préfixe gs://). Le compte de service Cloud Run doit disposer d'un accès en lecture à ce bucket. Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont synchronisés et exécutés. Tous les fichiers .sql trouvés sous ce préfixe sont exécutés dans l'ordre lexicographique. Nommez les scripts avec des préfixes numériques pour contrôler l'ordre d'exécution (ex. : '001_schema.sql', '002_data.sql'). Requis lorsque enable_custom_sql_scripts est à true. (ex. : 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Oui | `true` s'exécute en tant qu'utilisateur root de l'instance au lieu de l'utilisateur de l'application. |
| `nfs_instance_name` | `""` | **Non** | Cible une VM NFS spécifique au lieu de l'auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une VM NFS intégrée (mode autonome uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-7}

Créez un bucket et préparez deux scripts où le second dépend du premier, de sorte qu'un mauvais ordre échoue de manière explicite. Ils utilisent leur propre table, que Spoolman ignore :

```bash
gcloud storage buckets create "gs://$SERVICE-lab-sql" --project="$PROJECT" --location="$REGION"
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SERVICE-lab-sql/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<service>-lab-sql"      # paste the real bucket name ($SERVICE expanded)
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
- Définissez `enable_custom_sql_scripts = true` avec un chemin vide et lisez l'erreur au moment du plan (un préfixe vide n'exécuterait rien silencieusement).

#### Points de vigilance {#watch-out-for-7}

- Chaque `.sql` sous le préfixe s'exécute à chaque apply où le job s'exécute — écrivez des scripts idempotents (`IF NOT EXISTS`).
- Ne modifiez pas les tables propres à Spoolman ; ses migrations Alembic gèrent ce schéma et s'exécutent à chaque démarrage.
- `use_root = true` exécute du SQL arbitraire avec les privilèges globaux de l'instance sur une instance **partagée**.

#### Rétablir {#revert-7}

Définissez `enable_custom_sql_scripts = false` et videz le bucket/chemin, puis lancez un apply. Supprimez le bucket que vous avez créé : `gcloud storage rm -r "gs://$SERVICE-lab-sql"`. La table `lab_order` reste dans la base de données ; elle est inoffensive.

---

### Lab 10 — Cloud Armor & CDN (Groupe 10) {#lab-10--cloud-armor--cdn-group-10}

> **Objectif :** placer un équilibreur de charge HTTPS global (Global HTTPS Load Balancer) doté d'un WAF Cloud Armor et d'un CDN en amont du service, et prouver que le WAF bloque les attaques.

**Vous allez :** voir la protection CDN-sans-Armor se déclencher · provisionner l'équilibreur de charge, la règle (policy) et un certificat nip.io sans configuration · confirmer que la règle est associée et que le CDN est activé · observer une sonde XSS transformée en erreur 403 · voir l'URL directe `run.app` fermée.
**Durée :** 30 à 40 min (l'émission du certificat prend 10 à 30 min) · **Coût :** **oui** — les règles de transmission (forwarding rules), une IP globale et la règle Cloud Armor sont facturées tant qu'elles existent · **Prérequis / configuration externe :** aucun ; un domaine personnalisé est optionnel et nécessite le contrôle du DNS.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_domains` | `[]` | Oui | Liste des noms de domaine personnalisés à associer à l'équilibreur de charge Cloud Armor. Le module provisionne des certificats SSL gérés par Google pour chaque domaine. Le DNS doit être configuré pour pointer vers l'IP de l'équilibreur de charge avant que les certificats ne puissent être provisionnés. Utilisé uniquement lorsque enable_cloud_armor est à true. (ex. : ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge HTTPS global pour mettre en cache les ressources statiques et les réponses API sur les emplacements de périphérie de Google. Réduit la latence pour les utilisateurs finaux et déleste le service Cloud Run. Utilisé uniquement lorsque enable_cloud_armor est à true. |
| `enable_cloud_armor` | `false` | **Non** | Active une règle de sécurité de pare-feu d'application web (WAF) Cloud Armor frontée par un équilibreur de charge HTTPS global. Offre une protection contre les menaces du Top 10 de l'OWASP, une atténuation des attaques DDoS et des contrôles de liste blanche/noire d'IP. Une fois activé, configurez application_domains avec vos noms de domaine personnalisés. |
| `admin_ip_ranges` | `[]` | Oui | Liste des plages CIDR d'IP autorisées à contourner certaines restrictions réseau pour l'accès administratif. À utiliser pour mettre en liste blanche les plages d'IP du bureau ou du VPN pour un accès direct au service Cloud Run ou à Cloud SQL. (ex. : ['203.0.113.0/24', '198.51.100.0/24']) |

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

*Vérifié sur `App_CloudRun`, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur Spoolman.*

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
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health"   # expect 200
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Testez ensuite le WAF. Prévoyez **5 à 10 minutes après l'apply** pour que les règles prennent effet :

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/api/health"                              # expect 200
```

Un code 200 renvoyé par le LB et le chargement de l'interface Spoolman à l'adresse `https://$LB_HOST/` avec vos bobines listées prouvent l'ensemble de la chaîne — LB → Cloud Armor → NEG sans serveur → Cloud Run → Cloud SQL. Les bilans de santé du backend ne sont pas pris en charge pour les NEG sans serveur, la réponse HTTP constitue donc le seul signal.

#### Pour aller plus loin {#explore-further-8}

- `curl -sI "http://$LB_HOST/"` renvoie une redirection vers `https://$LB_HOST/` avec conservation de l'hôte. Appeler l'application par son IP brute génère une erreur de non-correspondance de certificat ; utilisez toujours l'hôte nip.io.
- Récupérez deux fois la même réponse statique et recherchez un en-tête `Age` pour vérifier la mise en cache CDN (il n'a pas été vérifié si les fichiers d'interface statiques de Spoolman portent des en-têtes cacheables ; lisez `Cache-Control` sur une réponse pour le savoir).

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

> **Objectif :** ajouter un bucket et un point de montage GCS Fuse, prouver qu'un fichier écrit à cet endroit persiste après une nouvelle révision, et confirmer que les données propres à Spoolman ne nécessitent ni l'un ni l'autre.

**Vous allez :** ajouter un bucket et le monter · effectuer un cycle écriture-redémarrage-lecture · constater que la configuration de base ne dispose d'aucun stockage d'application, et comprendre pourquoi c'est le comportement attendu pour Spoolman.
**Durée :** 25 min · **Coût :** faible · **Prérequis / configuration externe :** les deux options CMEK créent un anneau de clés et des clés KMS ; elles n'ont pas été testées lors du test de groupe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. Définissez sur false pour ignorer la création des buckets, par exemple lorsque les buckets sont gérés en externe ou existent déjà. Spoolman ne nécessite aucun bucket GCS — tout l'état réside dans Cloud SQL PostgreSQL — cette option est donc définie sur false par défaut. |
| `storage_buckets` | `[]` | **Non** | Liste des buckets GCS à provisionner pour l'application. Chaque entrée définit un bucket avec un suffixe de nom (ajouté au nom du projet et de l'application), une classe de stockage, le versionnement, des règles de cycle de vie et des contrôles d'accès. Utilisé uniquement lorsque create_cloud_storage est à true. Exemple : [&#123; name_suffix = "data", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le service Cloud Run en tant que volume persistant partagé. À utiliser pour le stockage de fichiers d'application qui doivent persister entre les redémarrages de conteneur et être partagés entre les instances. Spoolman stocke tout son état dans Cloud SQL PostgreSQL et ne nécessite aucun système de fichiers partagé, cette option est donc définie sur false par défaut. Lorsqu'elle est activée, configurez le chemin de montage du conteneur à l'aide de nfs_mount_path. Nécessite l'environnement d'exécution gen2. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. L'application lira et écrira les fichiers partagés à cet emplacement. Utilisé uniquement lorsque enable_nfs est à true. (p. ex., '/mnt/nfs', '/mnt', '/data') |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'intérieur du conteneur à l'aide de GCS Fuse. Chaque entrée spécifie le nom du bucket, le chemin de montage dans le conteneur et des options de montage facultatives. Nécessite l'environnement d'exécution gen2. Exemple : [&#123; name = "data", bucket_name = "my-app-data", mount_path = "/mnt/data", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée le trousseau de clés CMEK du projet / `storage-key` s'il est absent et accorde au compte de service les droits de chiffrement/déchiffrement sur celui-ci. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS pour Artifact Registry et l'accorde à l'identité de service du registre. **[Externe]** dans le sens où elle modifie l'état KMS du projet. |

#### Étape 1 — Configurer {#step-1--configure-9}

Le socle ne comporte **pas** de bucket d'application et **pas** de montage : `storage_buckets` et `gcs_volumes`
sont tous deux vides par défaut, et la configuration de Spoolman n'en ajoute aucun. Spoolman n'écrit rien sur le disque
qui doive persister — ses données sont dans PostgreSQL (tâche 2). Ajoutez tout de même un bucket et un montage pour en
comprendre le mécanisme :

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

Crée `gcs-$SERVICE-media` et déploie une nouvelle révision avec le volume. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media (and no /cloudsql — Spoolman connects over TCP)
```

Cloud Run ne vous donne pas accès au shell. Prouvez donc la durabilité grâce au bucket : envoyez un fichier, forcez une nouvelle révision, puis vérifiez que l'objet est toujours présent et que le service est toujours sain.

```bash
echo lab11 | gcloud storage cp - "gs://gcs-$SERVICE-media/marker.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/marker.txt"                # lab11
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"    # 200
```

(Le **Update** suivant supprime à nouveau la variable `LAB_RESTART`, ce qui est sans conséquence.)

**Où Spoolman écrit.** Par défaut, Spoolman utilise un fichier SQLite dans son répertoire de données —
le type de stockage qui se corrompt sur GCS Fuse ou NFS, car ceux-ci ne peuvent pas fournir ses verrouillages de fichiers.
Ce module évite totalement ce problème : `SPOOLMAN_DB_TYPE = postgres` envoie chaque écriture à Cloud SQL, de sorte qu'il n'y a aucun fichier de base de données à placer sur un stockage réseau. Ne montez rien par-dessus le répertoire de données de Spoolman « par sécurité » : avec PostgreSQL configuré, il ne contient rien dont vous ayez besoin, et si le paramètre de base de données venait à être perdu, un fichier SQLite sur un montage réseau serait pire que sur un disque local.

#### Pour aller plus loin {#explore-further-9}

- `enable_nfs = true` monte le serveur NFS partagé à `nfs_mount_path` (par défaut `/mnt/nfs`, un
  chemin générique que Spoolman n'utilise pas). `nfs_instance_name` épingle un serveur NFS spécifique par nom
  au lieu de celui découvert pour le tenant, et `nfs_instance_base_name` (par défaut `app-nfs`)
  est le nom de base utilisé lorsque le module doit créer le sien ; ces deux éléments n'ont d'importance que lorsque
  `enable_nfs = true`. *Code uniquement pour Spoolman.*
- `manage_storage_kms_iam = true` chiffre les buckets avec une clé gérée par le client ; vérifiez avec
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Points de vigilance {#watch-out-for-9}

- La suppression d'une entrée de `storage_buckets` supprime ce bucket et son contenu (`force_destroy`
  vaut true par défaut).
- Un montage sur un chemin où l'application n'écrit pas vous donne un bucket sain et vide. Seule une opération écriture–redémarrage–lecture via l'application prouve un chemin de montage ; pour Spoolman, il n'y a pas de tel chemin à prouver, car son état réside dans la base de données.

#### Rétablir {#revert-9}

```hcl
create_cloud_storage = false
storage_buckets      = []
gcs_volumes          = []
```

Ceci supprime `gcs-$SERVICE-media` et son fichier marqueur.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** trouver l'identité de la base de données de Spoolman, voir les alias `SPOOLMAN_DB_*` dont elle dépend, et faire pivoter son mot de passe automatiquement sans perturber Spoolman.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · lire les alias à côté de `DB_HOST` · activer la rotation automatique des mots de passe et l'exécuter de bout en bout.
**Temps :** 30 à 40 min · **Coût :** faible (un job de rotation et un petit service de répartition) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_database_name` | `"spoolman"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME (et, via db_name_env_var_name, en tant que SPOOLMAN_DB_NAME). Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des underscores. Le nom réel de la base de données inclut les identifiants du tenant et du déploiement pour garantir l'unicité entre les déploiements (par ex., 'spoolman', 'app_db'). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"spoolman"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER (et, via db_user_env_var_name, en tant que SPOOLMAN_DB_USERNAME). Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des underscores. Le nom d'utilisateur réel inclut les identifiants du tenant et du déploiement pour garantir l'unicité entre les déploiements (par ex., 'spoolman', 'app_svc'). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `db_host_env_var_name` | `"SPOOLMAN_DB_HOST"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données en plus du DB_HOST standard (par ex., 'SPOOLMAN_DB_HOST'). |
| `db_user_env_var_name` | `"SPOOLMAN_DB_USERNAME"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données en plus du DB_USER standard (par ex., 'SPOOLMAN_DB_USERNAME'). |
| `db_name_env_var_name` | `"SPOOLMAN_DB_NAME"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données en plus du DB_NAME standard (par ex., 'SPOOLMAN_DB_NAME'). |
| `db_port_env_var_name` | `"SPOOLMAN_DB_PORT"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données en plus du DB_PORT standard (par ex., 'SPOOLMAN_DB_PORT'). |
| `db_password_env_var_name` | `"SPOOLMAN_DB_PASSWORD"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données en plus du DB_PASSWORD standard (par ex., 'SPOOLMAN_DB_PASSWORD'). |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). La modifier sur un déploiement en cours d'exécution interrompt la connexion à la base de données — voir la section *Points de vigilance*. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données à l'aide de Cloud Run et Eventarc. Lorsqu'il est activé, le mot de passe de la base de données est renouvelé selon la planification définie par secret_rotation_period, et la nouvelle valeur est propagée à l'application via Secret Manager. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données avant de redémarrer le service Cloud Run pour prendre en compte la nouvelle valeur du secret. Permet à la réplication de Secret Manager de se terminer avant que l'application ne se reconnecte. (ex. : 90) |

#### Étape 1 — Configurer {#step-1--configure-10}

Les cinq champs `db_*_env_var_name` utilisent déjà par défaut les noms que Spoolman lit —
`SPOOLMAN_DB_HOST`, `SPOOLMAN_DB_PORT`, `SPOOLMAN_DB_USERNAME`, `SPOOLMAN_DB_NAME` et
`SPOOLMAN_DB_PASSWORD`. **Ne les touchez pas** : s'ils sont renommés, Spoolman ne trouve aucun hôte et soit échoue au démarrage, soit (si le paramètre de type était également perdu) revient à SQLite. Ajoutez uniquement un alias d'URL de service et la rotation :

```hcl
service_url_env_var_name       = "APP_PUBLIC_URL"   # Spoolman ignores it; it shows the mechanism
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update**. Ajoute l'alias (nouvelle révision) ainsi que le job de rotation, le service de répartition, le déclencheur Eventarc et un compte de service dédié au rotateur (~4 min).

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|SPOOLMAN_DB_|APP_PUBLIC_URL"
```

Attendez-vous à ce que `SPOOLMAN_DB_HOST`, `DB_HOST` et `DB_IP` soient tous égaux à l'IP privée Cloud SQL. Sur Cloud Run, l'alias est **toujours** l'IP privée, quel que soit le paramètre de socket ; ici, les deux coïncident uniquement parce que la configuration de Spoolman ne demande pas le volume de socket, donc `DB_HOST` est l'IP également. `SPOOLMAN_DB_PASSWORD` est une référence de secret, et `APP_PUBLIC_URL` est l'URL du service.

À présent, effectuez une rotation du mot de passe de bout en bout :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Attendez-vous à `=== Rotation complete. New=… Old=… ===` et à une nouvelle version de `ENABLED`, l'ancienne étant
`DISABLED` (conservée pour le retour arrière). Spoolman lit `SPOOLMAN_DB_PASSWORD` une seule fois, au démarrage ; forcez donc
une nouvelle instance — effectuez un **Update** avec une modification inoffensive (par ex.
`environment_variables = { ROTATION_CHECK = "1" }`) —, puis ouvrez la liste des bobines ; cela lit
la base de données avec le nouveau mot de passe.

La rotation s'exécute également selon sa propre planification : `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Pour aller plus loin {#explore-further-10}

- Définissez `application_database_name = "labdb"` et appliquez : aucune base de données `labdb` n'apparaît (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) et `DB_NAME` reste inchangé. Un bloc de validation sur une variable ne prouve pas qu'elle est consommée par un composant.
- `database_type` et `enable_cloudsql_volume` sont des champs de groupe 0 dans ce wrapper et ne sont **pas transmis** : la configuration de Spoolman fixe le moteur à `POSTGRES_15` et ne demande aucun volume de socket, de sorte que la modification de l'un ou l'autre ne change rien.

#### Points de vigilance {#watch-out-for-10}

- **`database_password_length` interrompt la connexion s'il est modifié sur un déploiement en cours d'exécution.** Il écrit un nouveau mot de passe dans Secret Manager et détruit l'ancienne version alors que la base de données conserve l'ancien mot de passe. Pour corriger ce problème, réexécutez le job de base de données idempotent : `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Utilisez `enable_auto_password_rotation` pour modifier les mots de passe.
- **`SPOOLMAN_DB_TYPE = postgres` est ce qui maintient les données dans Cloud SQL.** Les surcharger via `environment_variables` (Lab 6) enverrait les écritures vers un fichier SQLite à l'intérieur du conteneur, perdu lors du prochain démarrage à froid.
- Lors du diagnostic d'un échec de connexion, une ligne `pg_hba.conf … no encryption` sous `password authentication failed` correspond à la nouvelle tentative sans SSL de psql, et non à une défaillance TLS — corrigez les identifiants.

#### Rétablir {#revert-10}

Définissez `service_url_env_var_name = ""` et `enable_auto_password_rotation = false`, puis faites un apply. Le
job de rotation, le répartiteur, le déclencheur et le compte du rotateur sont supprimés ; la base de données conserve le mot de passe le
plus récent, qui correspond à la dernière version du secret. Les noms de `SPOOLMAN_DB_*` restent tels
qu'ils étaient.

---

### Lab 13 — Jobs et tâches planifiées (Groupe 13) {#lab-13--jobs--scheduled-tasks-group-13}

> **Objectif :** ajouter vos propres jobs uniques et récurrente autour de Spoolman, et comprendre pourquoi ce module,
> contrairement à la plupart, n'a pas de job d'initialisation par défaut à reformuler.

**Vous allez :** ajouter un job d'initialisation · ajouter un job nocturne qui appelle l'API de Spoolman · exécuter le
job planifié à la demande.
**Durée :** 25 min · **Coût :** faible · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des jobs Cloud Run exécutés une seule fois pendant ou après le déploiement pour initialiser l'application. Les cas d'usage courants incluent les migrations de bases de données, la configuration du schéma et le chargement de données initiales. Chaque job s'exécute séquentiellement dans l'ordre indiqué, sauf si depends_on_jobs est spécifié. Définissez execute_on_apply = true pour exécuter le job à chaque apply Terraform. Exemple : [&#123; name = "db-migrate", image = "my-app:latest", command = ["python", "manage.py", "migrate"], execute_on_apply = false }]. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées en tant que jobs Cloud Run déclenchés par Cloud Scheduler. Chaque entrée définit le conteneur du job, le calendrier au format cron, les limites de ressources et les montages de volumes NFS ou GCS optionnels. Définissez paused = true pour désactiver un job sans le supprimer. Exemple : [&#123; name = "daily-cleanup", schedule = "0 3 * * *", image = "my-app:latest", command = ["python", "cleanup.py"] }]. |

#### Étape 1 — Configurer {#step-1--configure-11}

La configuration de Spoolman ne livre **aucun** job d'initialisation : le job `db-create` du socle
crée la base de données et l'utilisateur, et Spoolman migre son propre schéma au démarrage. Par conséquent,
`initialization_jobs` commence vide et il n'y a rien à reformuler. Ajoutez un job d'initialisation et un
job planifié :

```hcl
initialization_jobs = [
  {
    name = "lab-marker", description = "Print a timestamp once per apply"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "spool-count", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS \"$SPOOLMAN_URL/api/v1/spool\" | head -c 400; echo"]
  env_vars = { SPOOLMAN_URL = "<your SERVICE_URL>" }
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Collez votre vrai `$SERVICE_URL` dans `SPOOLMAN_URL`. Le job atteint Spoolman comme n'importe quel autre
client, via son URL publique ; Spoolman n'a pas besoin de clé d'API.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée `$SERVICE-lab-marker`, `$SERVICE-spool-count` ainsi que le déclencheur du planificateur, et exécute le job
d'initialisation. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Odoo_CloudRun`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud run jobs executions list --job="$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-spool-count-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-spool-count-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-spool-count\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the start of the spool list (JSON)
```

Attendu : le job d'initialisation a réussi, le planificateur est `ENABLED` avec votre cron, et l'exécution manuelle
consigne le début de la liste des bobines de Spoolman. *L'appel `/api/v1/spool` est l'API REST de Spoolman ; le
câblage du job est celui du socle. Aucun des deux n'a été exécuté sur Spoolman.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `paused = true` sur l'entrée cron et relancez un apply : le job du planificateur devient `PAUSED`.
- Ajoutez `secret_env_vars` à un job pour lui fournir un secret (par exemple le mot de passe de la base de données, pour exécuter un
  rapport `psql` sur les tables de Spoolman).

#### Points de vigilance {#watch-out-for-11}

- Il n'y a pas de `db-init` par défaut après lequel se positionner : le job `db-create` du socle crée la
  base de données et l'utilisateur avant que vos jobs d'initialisation ne s'exécutent.
- `script_path` est relatif au répertoire du module.
- Les jobs d'initialisation contournent le point d'entrée du conteneur de Spoolman ; ce sont des conteneurs simples dotés de votre commande.
- Les jobs Cloud Run ont besoin d'au moins 1 vCPU / 512Mi ; les valeurs inférieures sont rejetées.

#### Rétablir {#revert-11}

```hcl
initialization_jobs = []
cron_jobs           = []
```

Vos jobs et le déclencheur sont supprimés.

---

### Lab 14 — Observabilité et santé (Groupe 14) {#lab-14--observability--health-group-14}

> **Objectif :** ajuster les sondes de Spoolman, obtenir un test de disponibilité qui vous alerte par bpeep, et ajouter votre propre
> alerte de métrique.

**Vous allez :** inspecter et ajuster les sondes en direct · créer un test de disponibilité sur `/api/health` ·
ajouter une alerte sur le volume de requêtes.
**Durée :** 20 min · **Coût :** faible (test de disponibilité ; une instance toujours active est requise — voir
ci-dessous) · **Prérequis :** `min_instance_count >= 1` (Lab 4) pour le test de disponibilité, et
`support_users` (Lab 2) si vous souhaitez recevoir des notifications.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe) Cloud Run, qui détermine quand le conteneur de l'application est prêt à recevoir du trafic après son démarrage. Cloud Run n'acheminera pas de requêtes vers l'instance tant que cette sonde n'aura pas réussi. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 0, timeout_seconds = 240, period_seconds = 240, failure_threshold = 1 }. |
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Cloud Run, qui vérifie périodiquement si le conteneur de l'application en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Cloud Run redémarre le conteneur. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 0, timeout_seconds = 1, period_seconds = 10, failure_threshold = 3 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration d'un test de disponibilité Google Cloud Monitoring qui envoie périodiquement des requêtes HTTP à l'application depuis plusieurs emplacements mondiaux. Déclenche une alerte si l'endpoint devient injoignable. Les valeurs check_interval et timeout doivent être spécifiées en secondes avec un suffixe 's'. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Règles d'alerte sur seuil de métrique notifiant `support_users`. Champs : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN`). |
| `liveness_probe` | see `variables.tf` | Yes | Configuration de la sonde de vivacité (liveness) de Cloud Run, qui vérifie régulièrement si le conteneur en cours d'exécution est sain. Si la sonde échoue failure_threshold fois de suite, Cloud Run redémarre le conteneur. Spoolman sert un statut JSON 200/OK sans authentification sur /api/health. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe` | see `variables.tf` | Yes | Configuration de la sonde de démarrage (startup) de Cloud Run, qui détermine quand le conteneur est prêt à recevoir du trafic après son lancement. Cloud Run ne route pas de requêtes vers l'instance tant que cette sonde n'a pas réussi. Spoolman sert un statut JSON 200/OK sans authentification sur /api/health une fois prêt. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 3 }. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "spoolman-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"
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
`$SERVICE-uptime-check` sur `/api/health` ciblant l'hôte du service (ou le nom d'hôte de l'équilibreur de charge si le Lab 10 est appliqué) ; une règle `$SERVICE-spoolman-request-volume`. Dans la console, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions en quelques minutes.

#### Pour aller plus loin {#explore-further-12}

- Définissez `min_instance_count = 0` et réappliquez : le test de disponibilité est supprimé. C'est voulu — un
  test ciblant un service passant à zéro instance signalera soit qu'il est hors service pendant son sommeil, soit le maintiendra chaud
  et le facturera discrètement comme toujours actif.
- Modifiez `startup_probe_config` et observez l'absence de modification sur la révision — ce qui confirme quels champs
  sont actifs.

#### Points de vigilance {#watch-out-for-12}

- Ne pointez pas un test de disponibilité vers `/healthz` : le frontal de Cloud Run répond lui-même à ce chemin, de sorte
  qu'un test externe échouerait indéfiniment alors que le service est sain.
- Gardez une marge généreuse pour la sonde de démarrage. La valeur par défaut accorde environ 40 secondes (10 s de délai, puis trois échecs espacés de 10 s) à Spoolman pour démarrer et exécuter ses migrations sur Cloud SQL ; c'était suffisant lors de l'enregistrement du 2026-08-18, mais une première migration lente ou une connexion Cloud SQL à froid peut dépasser ce seuil. Augmentez `failure_threshold` avant toute autre valeur.
- Le paramètre `uptime_check_config` du module définit par défaut son chemin sur `/`, qui dessert l'interface web ; `/api/health` est la vérification dédiée la plus économique.
- `startup_probe_config` et `health_check_config` sont acceptés mais n'ont aucun effet dans ce module ; `startup_probe` et `liveness_probe` sont les paramètres actifs.
- Pour `run.googleapis.com/request_latencies` (une métrique de distribution), définissez
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (ou un autre centile) dans l'alerte.

#### Rétablir {#revert-12}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```


---

### Lab 21 — Cache Redis (Groupe 21) {#lab-21--redis-cache-group-21}

> **Objectif :** voir exactement ce que le module indique à l'application concernant Redis et l'impact de la configuration d'un mot de passe.

**Ce que vous allez faire :** lire les variables Redis injectées · changer le port · définir `redis_auth` et observer ce qui est ajouté et ce qui est supprimé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Active Redis en tant que magasin de sessions applicatives et backend de cache. Lorsqu'il est défini sur true, configurez redis_host et redis_port pour pointer vers votre instance Redis. Recommandé pour les déploiements de production nécessitant des sessions persistantes ou un cache au niveau de l'application. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par l'application pour le stockage des sessions et le cache. Requis lorsque enable_redis est à true. Remplacez cette valeur par un hôte Redis externe tel qu'une instance Memorystore (par exemple, '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `6379` | Yes | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. (ex. : 6379) |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Crée le secret d'authentification Redis et une nouvelle révision (~2 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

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
- Définissez `enable_redis = false` pour les applications qui n'utilisent pas Redis.
- **Spoolman n'utilise pas Redis.** La configuration de Spoolman n'ajoute aucune variable Redis, et `enable_redis` a pour valeur par défaut `false`. L'activer injecte des variables `REDIS_*` qu'aucun composant de Spoolman ne lit ; effectuez ce lab uniquement pour découvrir ce que le socle injecte.

#### Rétablir {#revert-13}

```hcl
redis_port = 6379
redis_auth = ""
```

`REDIS_URL` revient et le secret d'authentification est supprimé.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer la journalisation d'audit détaillée et demander un périmètre VPC-SC tout en vérifiant honnêtement si un périmètre a été créé.

**Ce que vous allez faire :** activer les journaux d'audit DATA_READ/DATA_WRITE/ADMIN_READ et relire la configuration du projet · demander un périmètre VPC-SC en mode simulation (dry-run) · comparer ce que vous avez demandé avec les sorties du module.
**Durée :** 20 à 30 min · **Coût :** oui — les journaux d'audit détaillés augmentent le volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise]** pour VPC-SC : le projet doit appartenir à une **organisation** GCP, le déployeur a besoin de droits Access Context Manager au niveau de l'organisation, un projet imbriqué dans un dossier nécessite `organization_id`, et `admin_ip_ranges` ne doit pas être vide. La journalisation d'audit ne nécessite rien d'externe. Dans les projets gérés par RAD, les champs VPC-SC sont masqués.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. Lorsque cette option est définie sur true, l'accès aux API GCP est restreint aux requêtes provenant de l'intérieur du périmètre VPC-SC configuré, ce qui empêche l'exfiltration de données. Nécessite un périmètre VPC-SC existant dans le projet. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR pour le niveau d'accès réseau ; vide = détecter les sous-réseaux du VPC. |
| `vpc_sc_dry_run` | `true` | Oui | Journaliser les violations sans les bloquer. Conserver `true` jusqu'à ce que les journaux soient propres. |
| `organization_id` | `""` | Oui | ID d'organisation numérique ; requis pour les projets imbriqués dans des dossiers. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud (Cloud Audit Logs) détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement ADMIN_WRITE par défaut. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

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
   immuable ; le trafic bascule vers la plus récente qui est saine) :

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

6. **Effectuer une sauvegarde avant les modifications risquées** : `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 13).

7. **Ouvrir une session de base de données** pour inspection ou maintenance. L'instance partagée disposant généralement uniquement d'une IP privée, utilisez **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE`, mot de passe depuis `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Si l'instance possède une IP publique, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` fonctionne également.

8. **Attention aux quotas régionaux.** Un service "always-on" (toujours actif) mobilise le quota de processeur Cloud Run 24h/24 et 7j/7. Réduisez l'échelle avec `min_instance_count = 0` via **Update** ; n'utilisez jamais `gcloud run services update --scaling=0`, qui bloque définitivement le service à zéro instance tout en continuant à rapporter `Ready`.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-create\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Filtres de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` et
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Surveillance (monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation
   du processeur et de la mémoire. Le module crée des règles d'alerte sur le processeur et la mémoire lorsque la surveillance est configurée (`support_users`, `alert_policies` ou un test de disponibilité). Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé **et** que le service maintient au moins une instance active (Lab 6) ; vérifiez qu'il est vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

3. **Piste d'audit** — avec `enable_audit_logging = true` (Lab 18), les entrées d'accès aux données pour les secrets et KMS apparaissent sous **Logging → Logs Explorer** avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec la charge de travail déployée à l'intérieur du conteneur.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Un mauvais `container_port` ou une sonde de vivacité sur un chemin que l'application ne dessert pas empêche la révision d'être prête, tandis que le trafic reste sur la révision précédente.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 sans logs de conteneur :** lisez le titre de la page (Lab 15) — 404 de l'application, 404 de Google (`run.invoker` manquant ou chemin géré par le front-end comme `/healthz`), ou 404 de l'ingress (`404 Page not found`). Vérifiez `gcloud run services get-iam-policy "$SERVICE" …` pour `allUsers` avant de suspecter l'application.
- **200 mais l'application est cassée :** `/` répond 200 même lorsque la base de données est hors service — lisez le corps (`DB unavailable: …`) ou appelez `/db`.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et est accessible au compte de service, et que le job d'initialisation s'est terminé. `password authentication failed` après un apply qui a touché `database_password_length` signifie que le secret et la base de données ont divergé — relancez `$SERVICE-db-create`. La ligne `pg_hba.conf … no encryption` qui suit est une nouvelle tentative sans SSL de psql, et non un problème TLS.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-create" --project="$PROJECT" --region="$REGION"
  ```
  Spoolman n'a pas de job `db-init` propre : le job `db-create` du socle configure la base de données et l'utilisateur, et Spoolman migre son schéma au démarrage (consultez les logs du service en cas d'erreurs de migration).
- **Service frère inaccessible (`404` de l'intérieur) :** `additional_services` sont purement internes et leur URL injectée est publique — définissez `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 7).
- **L'application a perdu son URL Redis :** définir `redis_auth` retire `REDIS_URL` (Lab 11).
- **Échec du test de disponibilité sur un service sain :** il sonde `/healthz` à travers le front-end ; utilisez `/` (Lab 6). Pas de test de disponibilité du tout : le service passe à zéro.
- **Données manquantes après un redémarrage :** prouvez où l'application écrit avec un test d'écriture-redémarrage-lecture (Lab 9/10) — un point de montage sur le mauvais chemin a l'air sain et reste vide.
- **Les sondes WAF renvoient toujours 200 :** les règles Cloud Armor mettent 5 à 10 minutes à prendre effet après l'apply (Lab 17).
- **Échec du plan sur IAP, la barrière (fence) ou une combinaison de fonctionnalités :** lisez le message — ces protections se déclenchent avant toute modification (Labs 2, 5 et 10).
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
| Lab 5 | Secret `lab-api-key` que vous avez créé | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 14 | Fichiers `01-create.sql` / `02-insert.sql` locaux (les copies du bucket vont avec le bucket) | supprimer localement |
| Lab 16 | L'écran de marque / de consentement OAuth | ne peut pas être supprimé ; sans danger |
| Lab 17 | Enregistrement DNS A pour un domaine personnalisé | à supprimer chez votre fournisseur DNS |
| Lab I | Rôle supplémentaire accordé au compte `cloudrun-sa-…` **partagé** | `gcloud projects remove-iam-policy-binding` (illustré dans le Lab I) |
| Lab 8 | L'attestateur Binary Authorization / la clé KMS créée par le module si absente | ressources de projet partagées ; à conserver ou à supprimer délibérément |
| Lab 18 | Politique d'accès VPC-SC réutilisée depuis l'organisation | gérée par l'orga ; non supprimée |

Si la suppression échoue avec `resourceInUseByAnotherResource` sur le réseau peu de temps après la suppression du service, GCP est encore en train de libérer les réservations d'IP sans serveur du service — attendez 20 à 30 minutes et relancez **Delete**.

---

### Notes propres à Spoolman pour les tâches 3 à 6 {#spoolman-specific-notes-for-tasks-36}

- **Vérifiez le type de base de données après toute modification des variables d'environnement.** `curl -s "$SERVICE_URL/api/v1/info"` doit renvoyer `DatabaseType.POSTGRES`. Une réponse SQLite indique que `SPOOLMAN_DB_TYPE` a été perdu et que les écritures se font dans un fichier à l'intérieur du conteneur.
- **Mise à niveau.** Définissez `application_version` sur un tag exact de la page du paquet `ghcr.io/donkie/spoolman` (Lab 3). Spoolman migre le schéma lors du premier démarrage de la nouvelle révision ; une migration ne peut pas être annulée en revenant à l'ancien tag, commencez donc par exporter (Lab 7).
- **Échec du démarrage après une mise à niveau ou une connexion Cloud SQL à froid.** Lisez les logs de la révision pour identifier l'erreur de migration ou de connexion avant d'augmenter les limites des sondes (Lab 14).
- Le **nettoyage** (**Teardown**) supprime la base de données ainsi que toutes les bobines associées. Effectuez d'abord un export (Lab 7) si vous souhaitez conserver l'inventaire.

---


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface. Ne pas modifier sauf en cas de personnalisation du module. (ex. : "Spoolman_CloudRun : Déployer Spoolman, un gestionnaire de filament d'impression 3D auto-hébergé, sur Cloud Run v2 avec PostgreSQL 15.") |
| `module_documentation` | see `variables.tf` | **No** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. (ex. : 'https://docs.radmodules.dev/docs/modules/Spoolman_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Répertorie les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement (par ex. ["Cloud Run", "Cloud SQL", "Artifact Registry"]). |
| `credit_cost` | `40` | **No** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (ex. : 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si le paramètre est défini sur vrai (true), les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur vrai (true) pour qu'il soit répertorié publiquement dans le catalogue ; faux le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `container_image` | see `variables.tf` | Yes | URI complète de l'image de conteneur à déployer sur Cloud Run. Obligatoire lorsque container_image_source est défini sur 'prebuilt'. Utilise par défaut le conteneur de test hello de Cloud Run pour le provisionnement initial. (ex. : 'nginx:latest', 'us-docker.pkg.dev/cloudrun/container/hello') Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | see `variables.tf` | Yes | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Spécifie l'emplacement du Dockerfile, le contexte de build, les arguments de build et le dépôt Artifact Registry cible. Définissez enabled = false pour ignorer l'étape de build. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `8000` | Yes | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Cloud Run route le trafic HTTP entrant vers ce port. Doit correspondre au port sur lequel l'application s'associe. Spoolman écoute sur le port 8000 par défaut. (ex. : 8000) Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application ; le port est fixé par la configuration de Spoolman_Common. |
| `enable_cloudsql_volume` | `true` | Yes | Monte l'instance Cloud SQL sur le service Cloud Run sous forme de volume exposant un socket de domaine Unix (au chemin cloudsql_volume_mount_path), permettant des connexions par socket sécurisées vers Cloud SQL. Obligatoire lorsque l'application se connecte à Cloud SQL via un chemin de socket. À désactiver uniquement en cas de connexion par TCP avec une IP directe. Non référencé — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur vrai (true) et que Services_GCP n'a pas préconfiguré la politique. Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry pour ce déploiement. Sert de filet de sécurité — les images au-delà de ce nombre peuvent être supprimées par d'autres politiques de nettoyage, mais ne sont pas supprimées de manière indépendante. S'applique uniquement au référentiel créé de manière intégrée (inline) et se limite aux images de ce déploiement par nom de paquet. Définissez sur 0 pour désactiver la protection de rétention. (ex. : 7) Non référencée — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `delete_untagged_images` | `true` | Oui | Lorsqu'elle est vraie (true), supprime automatiquement les images de conteneur sans tag (couches orphelines et artefacts de build intermédiaires) du référentiel Artifact Registry créé de manière intégrée (inline). N'affecte que les images associées au nom d'application de ce déploiement — les autres images du même référentiel ne sont pas touchées. (ex. : true) Non référencée — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet à cet endroit — vérifié en direct : fixer à 7 jours a laissé la politique du référentiel à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées du dépôt Artifact Registry créé de manière intégrée. Les images comprises dans le compte max_images_to_retain sont toujours conservées quel que soit leur âge. Concerne uniquement les images associées au nom d'application de ce déploiement — les autres images du même dépôt ne sont pas modifiées. Définir sur 0 pour désactiver la suppression basée sur l'âge (par ex. 30). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement de type socle (Foundation), Services_GCP fournit un dépôt Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de 30 définie par Services_GCP). |
| `max_revisions_to_retain` | `7` | Oui | Nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Les révisions plus anciennes dépassant cette limite sont automatiquement supprimées. Les révisions qui desservent activement du trafic ne sont jamais supprimées. Définissez sur 0 pour désactiver le nettoyage (par ex. 7). Non référencé — le paramétrage de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `additional_containers` | `[]` | Oui | Conteneurs SIDECAR intégrés au pod (in-pod), ajoutés au MÊME service Cloud Run que l'application principale (révision multi-conteneur), partageant localhost et le cycle de vie du pod — distincts des services additionnels (services séparés). À utiliser pour les sidecars que l'application doit atteindre via un protocole non HTTP/loopback que la communication de service à service de Cloud Run ne peut pas transporter, par exemple une base de données MongoDB à laquelle l'application se connecte sur 127.0.0.1:27017. Le conteneur principal (entrée) démarre après chaque sidecar dont startup_tcp_port est défini. mount_nfs monte le volume Filestore partagé (nécessite enable_nfs=true) à l'emplacement nfs_mount_path, par exemple pour un répertoire de données de base de données. Exemple : [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Services Cloud Run séparés nommés `$SERVICE-<name>`. Leur URL est injectée dans le conteneur principal sous la forme `<NAME>_URL` (ou `output_env_var_name`). L'entrée par défaut est interne uniquement. |
| `container_resources` | voir `variables.tf` | Yes | Limites de CPU/mémoire (`cpu_request`, `mem_request` optionnels). |
| `database_type` | `"POSTGRES"` | **Non** | `POSTGRES`, `MYSQL` (et variantes épinglées) ou `NONE`. Avec `Services_GCP`, seuls une base de données et un utilisateur sont créés dans l'instance partagée de ce moteur. |
| `enable_mysql_plugins` | `false` | Oui | Identique à ci-dessus pour les plugins MySQL. |
| `enable_postgres_extensions` | `false` | Oui | Validation uniquement lors du déploiement direct de `App_CloudRun` — les extensions ne sont installées que lorsqu'un module wrapper les fournit. |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend l'exécution d'un job d'initialisation ou de configuration de base de données avant d'abandonner. Limite les provisionneurs qui exécutent des jobs via `gcloud run jobs execute --wait`, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins sur les durées de timeout du job multipliées par (max_retries + 1), plus une marge. |
| `module_writable_secret_ids` | `{}` | Oui | ID des secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès secretVersionAdder (écriture). Définis par les modules d'application dont les hooks de post-installation réécrivent des valeurs dans SM. Laissez vide lors d'un déploiement autonome. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application après l'approvisionnement. Nécessite enable_mysql_plugins = true et un database_type de type MySQL. Plugins courants : 'audit_log' (journalisation d'audit pour la conformité), 'validate_password' (application de la robustesse des mots de passe). Vérifiez la disponibilité des plugins pour votre version spécifique de MySQL dans Cloud SQL avant l'activation. Non référencé — la liste des plugins est dérivée de la configuration du module d'application (local.selected_module.mysql_plugins) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `network_name` | `""` | Oui | VPC auquel se connecter ; vide = découvrir le réseau `Services_GCP`. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume utilisé sur la révision. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application après l'approvisionnement via un job Cloud Run. Nécessite enable_postgres_extensions = true et un database_type de type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est dérivée de la configuration du module d'application (local.selected_module.postgres_extensions) lors d'un appel depuis un module wrapper, et non directement de cette variable. Le paramétrage de cette variable lors du déploiement autonome d'App_CloudRun n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **Non** | CIDR du sous-réseau principal du VPC **intégré** (mode autonome uniquement). Vide = un /24 unique dérivé par déploiement. Ignoré sur un socle `Services_GCP`, ce lab ne le modifie donc pas. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Cible une instance spécifique au lieu d'effectuer une découverte. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Environnement de déploiement et isolation | Ajouter des destinataires d'alertes et des libellés de coût, et exécuter Spoolman avec son propre compte de service au lieu de celui partagé par le tenant |
| Lab 3 — Identité de l'application | Renommer le nom d'affichage et la description de l'app, épingler un tag de release Spoolman et tracer l'image mise en miroir ainsi que la révision produite |
| Lab 4 — Exécution et passage à l'échelle | Dimensionner le CPU et la mémoire, supprimer les démarrages à froid et répartir le trafic entre les révisions |
| Lab 5 — Ingress, VPC et IAP | Contrôler qui peut accéder à l'URL `run.app` et placer une authentification Google devant Spoolman, qui ne dispose d'aucun mécanisme de connexion propre |
| Lab 6 — Variables d'environnement et secrets | Injecter des variables d'environnement en clair et provenant de Secret Manager, observer le déplacement automatique d'une variable nommée d'après ses identifiants vers Secret Manager, et ajouter des libellés et des annotations au service |
| Lab 7 — Sauvegarde et maintenance | Reprogrammer la sauvegarde de la base de données, en effectuer une à la demande et parcourir sa restauration |
| Lab 8 — CI/CD et intégration GitHub | Activer Binary Authorization et relire la stratégie ; parcourir (ou exécuter) le pipeline GitHub → Cloud Build → Cloud Deploy |
| Lab 9 — Initialisation personnalisée et SQL | Préparer des scripts SQL ordonnés dans un bucket et demander au module de les exécuter sur la base de données de l'application |
| Lab 10 — Cloud Armor et CDN | Placez un équilibreur de charge HTTPS global, le WAF Cloud Armor et un CDN en amont du service, et observez le blocage d'une sonde XSS |
| Lab 11 — Cloud Storage et NFS | Ajouter un bucket et un point de montage GCS Fuse, prouver que les fichiers survit à une nouvelle révision et confirmer que les données de Spoolman ne dépendent ni de l'un ni de l'autre |
| Lab 12 — Backend de base de données | Trouver la base de données et les identifiants de Spoolman, voir les alias `SPOOLMAN_DB_*` dont il dépend et exécuter une rotation automatique des mots de passe de bout en bout |
| Lab 13 — Jobs et tâches planifiées | Ajouter votre propre job d'initialisation et un job planifié qui appelle l'API de Spoolman |
| Lab 14 — Observabilité et santé | Ajuster les sondes `/api/health` de Spoolman, créer un test de disponibilité et une règle d'alerte personnalisée |
| Lab 21 — Cache Redis | Voir exactement quelles variables Redis le module injecte et pourquoi Spoolman ne les lit pas |
| Lab 22 — VPC Service Controls et journaux d'audit | Activer les journaux d'audit détaillés, tenter de configurer un périmètre VPC-SC et vérifier s'il a réellement été créé |
